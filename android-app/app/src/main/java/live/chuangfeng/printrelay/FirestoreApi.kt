package live.chuangfeng.printrelay

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

object FirestoreApi {
    private const val API_KEY = "AIzaSyDEid2JR2qNEb9WiztnrvtWM-P2_Z7d8ko"
    private const val PROJECT = "xinyue-brunch"
    private const val APP_ID = "xinyue-brunch-prod"
    private const val BASE =
        "https://firestore.googleapis.com/v1/projects/$PROJECT/databases/(default)/documents/artifacts/$APP_ID/public/data"

    private const val PREFS = "relay_auth"
    private var idToken: String? = null
    private var refreshToken: String? = null
    private var expiresAt: Long = 0

    @Synchronized
    fun ensureAuth(context: Context): Boolean {
        val sp = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        if (idToken == null) {
            idToken = sp.getString("id_token", null)
            refreshToken = sp.getString("refresh_token", null)
            expiresAt = sp.getLong("expires_at", 0)
        }
        if (idToken != null && System.currentTimeMillis() < expiresAt - 60_000) return true
        return try {
            val rt = refreshToken
            val json = if (rt != null) {
                val body = "grant_type=refresh_token&refresh_token=" +
                    URLEncoder.encode(rt, "UTF-8")
                postForm("https://securetoken.googleapis.com/v1/token?key=$API_KEY", body)
            } else {
                val body = JSONObject().put("returnSecureToken", true).toString()
                postJson("https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=$API_KEY", body)
            }
            val obj = JSONObject(json)
            idToken = obj.optString("idToken").ifBlank { obj.optString("id_token") }
            val newRefresh = obj.optString("refreshToken").ifBlank { obj.optString("refresh_token") }
            if (newRefresh.isNotBlank()) refreshToken = newRefresh
            val expiresIn = obj.optString("expiresIn").ifBlank { obj.optString("expires_in") }.toLongOrNull() ?: 3600
            expiresAt = System.currentTimeMillis() + expiresIn * 1000
            sp.edit()
                .putString("id_token", idToken)
                .putString("refresh_token", refreshToken)
                .putLong("expires_at", expiresAt)
                .apply()
            idToken != null
        } catch (e: Exception) {
            false
        }
    }

    fun fetchStationsAndItemMap(context: Context): Triple<List<Station>, Map<String, String>, String> {
        val stations = mutableListOf<Station>()
        val itemMap = mutableMapOf<String, String>()
        var printTiming = "dinein_immediate_takeout_confirm"
        try {
            val profile = getDoc("settings/storeProfile")
            val fields = profile?.optJSONObject("fields")
            fields?.optJSONObject("printTiming")?.optString("stringValue")?.let {
                if (it.isNotBlank()) printTiming = it
            }
            val stArr = fields?.optJSONObject("stations")?.optJSONObject("arrayValue")?.optJSONArray("values")
            if (stArr != null) {
                for (i in 0 until stArr.length()) {
                    val f = stArr.optJSONObject(i)?.optJSONObject("mapValue")?.optJSONObject("fields") ?: continue
                    val id = f.optJSONObject("id")?.optString("stringValue") ?: continue
                    val name = f.optJSONObject("name")?.optString("stringValue") ?: id
                    stations.add(Station(id, name))
                }
            }
            val menuDoc = getDoc("settings/customMenuData")
            val menus = menuDoc?.optJSONObject("fields")
                ?.optJSONObject("menus")?.optJSONObject("arrayValue")?.optJSONArray("values")
            if (menus != null) {
                for (i in 0 until menus.length()) {
                    val catFields = menus.optJSONObject(i)?.optJSONObject("mapValue")?.optJSONObject("fields") ?: continue
                    val stationId = catFields.optJSONObject("stationId")?.optString("stringValue").orEmpty()
                    val items = catFields.optJSONObject("items")?.optJSONObject("arrayValue")?.optJSONArray("values")
                        ?: continue
                    for (j in 0 until items.length()) {
                        val itf = items.optJSONObject(j)?.optJSONObject("mapValue")?.optJSONObject("fields") ?: continue
                        val name = itf.optJSONObject("name")?.optString("stringValue") ?: continue
                        if (stationId.isNotBlank()) itemMap[name] = stationId
                    }
                }
            }
        } catch (_: Exception) {
        }
        return Triple(stations, itemMap, printTiming)
    }

    fun fetchRecentOrders(limit: Int = 20): List<PrintOrder> {
        val query = JSONObject().apply {
            put(
                "structuredQuery", JSONObject().apply {
                    put("from", JSONArray().put(JSONObject().put("collectionId", "orders")))
                    put(
                        "orderBy", JSONArray().put(
                            JSONObject().put("field", JSONObject().put("fieldPath", "createdAt"))
                                .put("direction", "DESCENDING")
                        )
                    )
                    put("limit", limit)
                }
            )
        }
        val raw = postJson("$BASE:runQuery", query.toString(), idToken)
        val arr = JSONArray(raw)
        val out = mutableListOf<PrintOrder>()
        for (i in 0 until arr.length()) {
            val doc = arr.optJSONObject(i)?.optJSONObject("document") ?: continue
            parseOrder(doc)?.let { out.add(it) }
        }
        return out
    }

    private fun parseOrder(doc: JSONObject): PrintOrder? {
        val name = doc.optString("name")
        val id = name.substringAfterLast('/')
        val f = doc.optJSONObject("fields") ?: return null
        val number = stringOf(f, "orderNumber")
        val createdAt = longOf(f, "createdAt")
        val status = stringOf(f, "status")
        val items = mutableListOf<PrintItem>()

        val arr = f.optJSONObject("items")?.optJSONObject("arrayValue")?.optJSONArray("values")
        if (arr != null) {
            for (i in 0 until arr.length()) {
                val itf = arr.optJSONObject(i)?.optJSONObject("mapValue")?.optJSONObject("fields") ?: continue
                val n = stringOf(itf, "name")
                val q = longOf(itf, "qty").toInt().let { if (it <= 0) 1 else it }
                val pr = longOf(itf, "price").toInt()
                if (n.isNotBlank()) items.add(PrintItem(n, q, pr))
            }
        }
        return PrintOrder(
            id = id,
            number = number.ifBlank { "---" },
            createdAt = createdAt,
            diningType = stringOf(f, "diningType"),
            table = stringOf(f, "tableNumber"),
            note = stringOf(f, "note"),
            status = status,
            items = items,
            total = longOf(f, "totalPrice").toInt(),
            customer = stringOf(f, "customerName"),
            phone = stringOf(f, "customerPhone"),
            paid = stringOf(f, "paymentStatus") == "paid"
        )
    }

    private fun stringOf(f: JSONObject, key: String): String =
        f.optJSONObject(key)?.optString("stringValue").orEmpty()

    private fun longOf(f: JSONObject, key: String): Long =
        f.optJSONObject(key)?.optString("integerValue")?.toLongOrNull()
            ?: f.optJSONObject(key)?.optString("doubleValue")?.toDoubleOrNull()?.toLong()
            ?: 0L

    private fun getDoc(path: String): JSONObject? {
        val raw = get("$BASE/$path")
        return try {
            JSONObject(raw)
        } catch (e: Exception) {
            null
        }
    }

    private fun get(url: String): String {
        val conn = URL(url).openConnection() as HttpURLConnection
        conn.requestMethod = "GET"
        conn.connectTimeout = 15000
        conn.readTimeout = 15000
        idToken?.let { conn.setRequestProperty("Authorization", "Bearer $it") }
        return readResponse(conn)
    }

    private fun postJson(url: String, body: String, token: String? = null): String {
        val conn = URL(url).openConnection() as HttpURLConnection
        conn.requestMethod = "POST"
        conn.doOutput = true
        conn.connectTimeout = 15000
        conn.readTimeout = 15000
        conn.setRequestProperty("Content-Type", "application/json; charset=utf-8")
        token?.let { conn.setRequestProperty("Authorization", "Bearer $it") }
        OutputStreamWriter(conn.outputStream, "UTF-8").use { it.write(body) }
        return readResponse(conn)
    }

    private fun postForm(url: String, body: String): String {
        val conn = URL(url).openConnection() as HttpURLConnection
        conn.requestMethod = "POST"
        conn.doOutput = true
        conn.connectTimeout = 15000
        conn.readTimeout = 15000
        conn.setRequestProperty("Content-Type", "application/x-www-form-urlencoded")
        OutputStreamWriter(conn.outputStream, "UTF-8").use { it.write(body) }
        return readResponse(conn)
    }

    private fun readResponse(conn: HttpURLConnection): String {
        val code = conn.responseCode
        val stream = if (code in 200..299) conn.inputStream else conn.errorStream
        val text = BufferedReader(InputStreamReader(stream ?: return "", "UTF-8")).use { it.readText() }
        if (code !in 200..299) throw RuntimeException("HTTP $code: $text")
        return text
    }
}
