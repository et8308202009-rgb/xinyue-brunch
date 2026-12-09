package live.chuangfeng.printrelay

import android.Manifest
import android.app.AlertDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.InputType
import android.view.View
import android.view.ViewGroup
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Spinner
import android.widget.Switch
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID

class MainActivity : AppCompatActivity() {

    private lateinit var statusText: TextView
    private lateinit var printersBox: LinearLayout
    private lateinit var logText: TextView
    private lateinit var autoSwitch: Switch

    private val handler = Handler(Looper.getMainLooper())
    private val tick = object : Runnable {
        override fun run() {
            refreshStatus()
            refreshLog()
            handler.postDelayed(this, 2000)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(buildUi())
        requestNeededPermissions()
        refreshPrinters()
        autoSwitch.isChecked = Prefs.autoPrint(this)
        if (autoSwitch.isChecked) startRelay()
    }

    override fun onStart() {
        super.onStart()
        handler.post(tick)
    }

    override fun onStop() {
        handler.removeCallbacks(tick)
        super.onStop()
    }

    override fun onResume() {
        super.onResume()
        refreshPrinters()
        refreshLog()
    }

    // ---------- UI ----------

    private fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()

    private fun buildUi(): View {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(28), dp(20), dp(28))
            setBackgroundColor(0xFFF9F6EF.toInt())
        }

        root.addView(TextView(this).apply {
            text = "創峰出單中繼"
            textSize = 24f
            setTextColor(0xFF4A1010.toInt())
            setTypeface(typeface, android.graphics.Typeface.BOLD)
        })
        root.addView(TextView(this).apply {
            text = "監聽雲端新單，依區域送到不同藍牙印表機"
            textSize = 13f
            setTextColor(0xFF7A6A55.toInt())
            setPadding(0, dp(4), 0, dp(16))
        })

        statusText = TextView(this).apply {
            text = "狀態：待命"
            textSize = 14f
            setTextColor(0xFF1F5C3A.toInt())
            setPadding(0, 0, 0, dp(12))
        }
        root.addView(statusText)

        root.addView(Button(this).apply {
            text = "＋ 新增藍牙印表機"
            setOnClickListener { showAddPrinterDialog() }
        })

        printersBox = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(0, dp(12), 0, dp(12))
        }
        root.addView(printersBox)

        autoSwitch = Switch(this).apply {
            text = "自動出單（前景服務，關閉螢幕也運作）"
            textSize = 14f
            setPadding(0, dp(8), 0, dp(8))
            setOnCheckedChangeListener { _, checked ->
                Prefs.setAutoPrint(this@MainActivity, checked)
                if (checked) startRelay() else stopRelay()
            }
        }
        root.addView(autoSwitch)

        root.addView(Button(this).apply {
            text = "測試列印（全部印表機）"
            setOnClickListener { testAll() }
        })

        root.addView(Button(this).apply {
            text = "最近訂單／補印"
            setOnClickListener { showRecentOrders() }
        })

        root.addView(TextView(this).apply {
            text = "執行紀錄"
            textSize = 14f
            setTypeface(typeface, android.graphics.Typeface.BOLD)
            setPadding(0, dp(18), 0, dp(6))
        })

        logText = TextView(this).apply {
            textSize = 11f
            typeface = android.graphics.Typeface.MONOSPACE
            setTextColor(0xFF333333.toInt())
            setBackgroundColor(0xFFFFFFFF.toInt())
            setPadding(dp(8), dp(8), dp(8), dp(8))
        }
        root.addView(logText)

        root.addView(Button(this).apply {
            text = "清除紀錄"
            setOnClickListener {
                Prefs.clearLogs(this@MainActivity)
                refreshLog()
            }
        })

        return ScrollView(this).apply { addView(root) }
    }

    private fun refreshPrinters() {
        printersBox.removeAllViews()
        val list = Prefs.printers(this)
        if (list.isEmpty()) {
            printersBox.addView(TextView(this).apply {
                text = "尚未新增印表機"
                textSize = 13f
                setTextColor(0xFF8A7A66.toInt())
            })
            return
        }
        list.forEach { printer ->
            val row = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                setPadding(0, dp(8), 0, dp(8))
                gravity = android.view.Gravity.CENTER_VERTICAL
            }
            val info = TextView(this).apply {
                text = "${printer.name}\n${printer.mac} · ${Prefs.stationName(this@MainActivity, printer.stationId)}"
                textSize = 13f
                setTextColor(0xFF3A2A1A.toInt())
                layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
            }
            row.addView(info)
            row.addView(Button(this).apply {
                text = "測試"
                setOnClickListener { testPrint(printer) }
            })
            row.addView(Button(this).apply {
                text = "刪除"
                setOnClickListener {
                    AlertDialog.Builder(this@MainActivity)
                        .setMessage("刪除「${printer.name}」？")
                        .setPositiveButton("刪除") { _, _ ->
                            Prefs.removePrinter(this@MainActivity, printer.id)
                            refreshPrinters()
                        }
                        .setNegativeButton("取消", null)
                        .show()
                }
            })
            printersBox.addView(row)
        }
    }

    private fun showAddPrinterDialog() {
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(8), dp(20), 0)
        }
        val nameInput = EditText(this).apply {
            hint = "印表機名稱（例如：廚房機）"
            inputType = InputType.TYPE_CLASS_TEXT
        }
        val macInput = EditText(this).apply {
            hint = "藍牙 MAC（例如：66:22:11:AA:BB:CC）"
            inputType = InputType.TYPE_CLASS_TEXT
        }
        val stations = Prefs.stations(this)
        val labels = mutableListOf("全部（所有區域都印）")
        stations.forEach { labels.add(it.name) }
        val spinner = Spinner(this)
        spinner.adapter = ArrayAdapter(this, android.R.layout.simple_spinner_dropdown_item, labels)

        box.addView(nameInput)
        box.addView(macInput)
        box.addView(TextView(this).apply {
            text = "負責區域"
            textSize = 12f
            setPadding(0, dp(12), 0, dp(4))
        })
        box.addView(spinner)

        AlertDialog.Builder(this)
            .setTitle("新增藍牙印表機")
            .setView(box)
            .setPositiveButton("新增") { _, _ ->
                val name = nameInput.text.toString().trim().ifBlank { "印表機" }
                val mac = macInput.text.toString().trim().uppercase()
                if (!Regex("^([0-9A-F]{2}:){5}[0-9A-F]{2}$").matches(mac)) {
                    toast("MAC 格式不對，請像 66:22:11:AA:BB:CC")
                    return@setPositiveButton
                }
                val idx = spinner.selectedItemPosition
                val stationId = if (idx <= 0) "all" else stations[idx - 1].id
                Prefs.addPrinter(
                    this,
                    PrinterCfg(UUID.randomUUID().toString(), name, mac, stationId)
                )
                refreshPrinters()
            }
            .setNegativeButton("取消", null)
            .show()
    }

    private fun showRecentOrders() {
        toast("讀取最近訂單…")
        Thread {
            val orders = try {
                if (!FirestoreApi.ensureAuth(this)) emptyList<PrintOrder>()
                else FirestoreApi.fetchRecentOrders(10)
            } catch (e: Exception) {
                emptyList<PrintOrder>()
            }
            runOnUiThread {
                if (orders.isEmpty()) {
                    toast("讀不到最近訂單（請確認網路）")
                    return@runOnUiThread
                }
                val labels = orders.map { o ->
                    "#${o.number}  ${timeStr(o.createdAt)}  ${o.diningType}" +
                        (if (o.table.isNotBlank()) " " + o.table else "") +
                        "  ${o.items.size} 項"
                }.toTypedArray()
                AlertDialog.Builder(this)
                    .setTitle("選擇要補印的訂單")
                    .setItems(labels) { _, which -> choosePrinterFor(orders[which]) }
                    .setNegativeButton("取消", null)
                    .show()
            }
        }.start()
    }

    private fun choosePrinterFor(order: PrintOrder) {
        val printers = Prefs.printers(this)
        if (printers.isEmpty()) {
            toast("請先新增印表機")
            return
        }
        val labels = printers.map {
            "${it.name}（${Prefs.stationName(this, it.stationId)}）"
        }.toTypedArray()
        AlertDialog.Builder(this)
            .setTitle("用哪一台補印 #${order.number}？")
            .setItems(labels) { _, which -> printOrderTo(order, printers[which]) }
            .setNegativeButton("取消", null)
            .show()
    }

    private fun printOrderTo(order: PrintOrder, printer: PrinterCfg) {
        toast("補印中：${printer.name}")
        Thread {
            val err = try {
                if (!FirestoreApi.ensureAuth(this)) {
                    "Firebase 登入失敗"
                } else if (printer.stationId == "all") {
                    BtPrinter.print(this, printer.mac, EscPos.toBytes(EscPos.counterTicket(order)))
                } else {
                    val (_, map) = FirestoreApi.fetchStationsAndItemMap(this)
                    val items = order.items.filter {
                        (map[it.name] ?: stationsFirstId()) == printer.stationId
                    }
                    if (items.isEmpty()) {
                        runOnUiThread {
                            toast("這筆單沒有「${Prefs.stationName(this, printer.stationId)}」的品項")
                        }
                        return@Thread
                    }
                    BtPrinter.print(
                        this,
                        printer.mac,
                        EscPos.toBytes(
                            EscPos.ticket(
                                order.copy(items = items),
                                Prefs.stationName(this, printer.stationId)
                            )
                        )
                    )
                }
            } catch (e: Exception) {
                e.message ?: "補印失敗"
            }
            runOnUiThread {
                toast(if (err == null) "已補印 #${order.number} → ${printer.name}" else err)
            }
        }.start()
    }

    private fun stationsFirstId(): String = Prefs.stations(this).firstOrNull()?.id ?: "kitchen"

    private fun timeStr(ts: Long): String =
        SimpleDateFormat("HH:mm", Locale.TAIWAN).format(Date(ts))

    private fun testAll() {        val list = Prefs.printers(this)
        if (list.isEmpty()) {
            toast("請先新增印表機")
            return
        }
        list.forEach { testPrint(it) }
    }

    private fun testPrint(printer: PrinterCfg) {
        toast("正在列印測試單：${printer.name}")
        Thread {
            val station = Prefs.stationName(this, printer.stationId)
            val bytes = EscPos.toBytes(EscPos.sample(station))
            val err = BtPrinter.print(this, printer.mac, bytes)
            runOnUiThread {
                toast(if (err == null) "測試列印已送出：${printer.name}" else err)
            }
        }.start()
    }

    private fun startRelay() {
        Prefs.setAutoPrint(this, true)
        ContextCompat.startForegroundService(this, Intent(this, RelayService::class.java))
        statusText.text = "狀態：自動出單中（前景服務）"
    }

    private fun stopRelay() {
        Prefs.setAutoPrint(this, false)
        stopService(Intent(this, RelayService::class.java))
        statusText.text = "狀態：已停止"
    }

    private fun refreshLog() {
        val lines = Prefs.logs(this)
        logText.text = if (lines.isEmpty()) "（尚無紀錄）" else lines.takeLast(60).joinToString("\n")
    }

    private fun refreshStatus() {
        if (!Prefs.autoPrint(this)) {
            statusText.text = "狀態：未啟動（請開啟下方「自動出單」）"
            statusText.setTextColor(0xFF7A6A55.toInt())
            return
        }
        val (ok, at, msg) = Prefs.status(this)
        val t = if (at > 0) SimpleDateFormat("HH:mm:ss", Locale.TAIWAN).format(Date(at)) else "—"
        if (ok) {
            statusText.text = "🟢 已連線 Firebase · 最後同步 $t · 已印 ${Prefs.handled(this)} 筆"
            statusText.setTextColor(0xFF1F5C3A.toInt())
        } else {
            statusText.text = "🔴 無法連線：$msg（最後成功 $t）"
            statusText.setTextColor(0xFFB3261E.toInt())
        }
    }

    private fun requestNeededPermissions() {
        val perms = mutableListOf<String>()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            perms.add(Manifest.permission.BLUETOOTH_CONNECT)
            perms.add(Manifest.permission.BLUETOOTH_SCAN)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            perms.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        val missing = perms.filter {
            ContextCompat.checkSelfPermission(this, it) != PackageManager.PERMISSION_GRANTED
        }
        if (missing.isNotEmpty()) {
            requestPermissions(missing.toTypedArray(), 10)
        }
    }

    private fun toast(msg: String) {
        Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()
    }
}
