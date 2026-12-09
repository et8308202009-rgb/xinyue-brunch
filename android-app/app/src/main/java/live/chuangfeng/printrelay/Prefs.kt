package live.chuangfeng.printrelay

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

object Prefs {
    private const val NAME = "relay_prefs"
    private const val KEY_PRINTERS = "printers"
    private const val KEY_STATIONS = "stations"
    private const val KEY_PROCESSED = "processed"
    private const val KEY_AUTO = "auto_print"
    private const val KEY_LOGS = "logs"
    private const val KEY_LAST_TS = "last_order_ts"

    private fun sp(c: Context) = c.getSharedPreferences(NAME, Context.MODE_PRIVATE)

    fun printers(c: Context): MutableList<PrinterCfg> {
        val raw = sp(c).getString(KEY_PRINTERS, "") ?: ""
        val out = mutableListOf<PrinterCfg>()
        if (raw.isNotBlank()) {
            try {
                val arr = JSONArray(raw)
                for (i in 0 until arr.length()) {
                    val o = arr.getJSONObject(i)
                    out.add(
                        PrinterCfg(
                            o.optString("id", UUID.randomUUID().toString()),
                            o.optString("name", "印表機"),
                            o.optString("mac", ""),
                            o.optString("stationId", "all")
                        )
                    )
                }
            } catch (_: Exception) {
            }
        }
        return out
    }

    fun savePrinters(c: Context, list: List<PrinterCfg>) {
        val arr = JSONArray()
        list.forEach {
            arr.put(
                JSONObject()
                    .put("id", it.id)
                    .put("name", it.name)
                    .put("mac", it.mac)
                    .put("stationId", it.stationId)
            )
        }
        sp(c).edit().putString(KEY_PRINTERS, arr.toString()).apply()
    }

    fun addPrinter(c: Context, p: PrinterCfg) {
        val list = printers(c)
        list.add(p)
        savePrinters(c, list)
    }

    fun removePrinter(c: Context, id: String) {
        val list = printers(c).filterNot { it.id == id }
        savePrinters(c, list)
    }

    fun stations(c: Context): MutableList<Station> {
        val raw = sp(c).getString(KEY_STATIONS, "") ?: ""
        val out = mutableListOf<Station>()
        if (raw.isNotBlank()) {
            try {
                val arr = JSONArray(raw)
                for (i in 0 until arr.length()) {
                    val o = arr.getJSONObject(i)
                    out.add(Station(o.optString("id"), o.optString("name")))
                }
            } catch (_: Exception) {
            }
        }
        if (out.isEmpty()) {
            out.add(Station("kitchen", "廚房"))
            out.add(Station("drink", "飲料台"))
        }
        return out
    }

    fun saveStations(c: Context, list: List<Station>) {
        val arr = JSONArray()
        list.forEach { arr.put(JSONObject().put("id", it.id).put("name", it.name)) }
        sp(c).edit().putString(KEY_STATIONS, arr.toString()).apply()
    }

    fun stationName(c: Context, id: String): String {
        if (id == "all") return "全部"
        return stations(c).firstOrNull { it.id == id }?.name ?: id
    }

    fun processed(c: Context): MutableSet<String> {
        val raw = sp(c).getString(KEY_PROCESSED, "") ?: ""
        return raw.split(",").filter { it.isNotBlank() }.toMutableSet()
    }

    fun markProcessed(c: Context, id: String) {
        val set = processed(c)
        set.add(id)
        val trimmed = set.toList().takeLast(400)
        sp(c).edit().putString(KEY_PROCESSED, trimmed.joinToString(",")).apply()
    }

    fun isPrinted(c: Context, orderId: String, printerId: String): Boolean =
        processed(c).contains("$orderId|$printerId")

    fun markPrinted(c: Context, orderId: String, printerId: String) {
        val set = processed(c)
        set.add("$orderId|$printerId")
        val trimmed = set.toList().takeLast(800)
        sp(c).edit().putString(KEY_PROCESSED, trimmed.joinToString(",")).apply()
    }

    // simple log ring buffer
    fun log(c: Context, line: String) {
        val cur = sp(c).getString(KEY_LOGS, "") ?: ""
        val lines = (cur.split("\n").filter { it.isNotBlank() } + line).takeLast(200)
        sp(c).edit().putString(KEY_LOGS, lines.joinToString("\n")).apply()
    }

    fun logs(c: Context): List<String> {
        val cur = sp(c).getString(KEY_LOGS, "") ?: ""
        return cur.split("\n").filter { it.isNotBlank() }
    }

    fun clearLogs(c: Context) {
        sp(c).edit().remove(KEY_LOGS).apply()
    }

    fun autoPrint(c: Context): Boolean = sp(c).getBoolean(KEY_AUTO, false)
    fun setAutoPrint(c: Context, v: Boolean) {
        sp(c).edit().putBoolean(KEY_AUTO, v).apply()
    }

    // 服務狀態（給主畫面顯示）
    fun setStatus(c: Context, ok: Boolean, msg: String) {
        sp(c).edit()
            .putBoolean("st_ok", ok)
            .putLong("st_at", System.currentTimeMillis())
            .putString("st_msg", msg)
            .apply()
    }

    fun status(c: Context): Triple<Boolean, Long, String> {
        val p = sp(c)
        return Triple(p.getBoolean("st_ok", false), p.getLong("st_at", 0L), p.getString("st_msg", "") ?: "")
    }

    fun setHandled(c: Context, n: Int) {
        sp(c).edit().putInt("handled", n).apply()
    }

    fun handled(c: Context): Int = sp(c).getInt("handled", 0)
}