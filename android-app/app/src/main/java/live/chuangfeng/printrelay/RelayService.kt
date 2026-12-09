package live.chuangfeng.printrelay

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class RelayService : Service() {

    companion object {
        const val CHANNEL = "relay_channel"
        const val ACTION_LOG = "live.chuangfeng.printrelay.LOG"
        const val ACTION_STOP = "live.chuangfeng.printrelay.STOP"
    }

    @Volatile
    private var running = true

    private var worker: Thread? = null
    private var stations: List<Station> = emptyList()
    private var itemStation: Map<String, String> = emptyMap()
    private var lastSettingsAt = 0L
    private var printTiming = "dinein_immediate_takeout_confirm"
    private var handled = 0

    override fun onCreate() {
        super.onCreate()
        createChannel()
        startForeground(1, buildNotification("準備中…"))
        handled = Prefs.handled(this)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            running = false
            stopSelf()
            return START_NOT_STICKY
        }
        if (worker == null) {
            worker = Thread { loop() }.also { it.start() }
        }
        return START_STICKY
    }

    override fun onDestroy() {
        running = false
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun loop() {
        while (running) {
            try {
                if (!FirestoreApi.ensureAuth(this)) {
                    Prefs.setStatus(this, false, "Firebase 登入失敗")
                    log("Firebase 登入失敗，稍後重試")
                    Thread.sleep(5000)
                    continue
                }
                val now = System.currentTimeMillis()
                if (stations.isEmpty() || now - lastSettingsAt > 300_000) {
                    val (st, map, timing) = FirestoreApi.fetchStationsAndItemMap(this)
                    if (st.isNotEmpty()) {
                        stations = st
                        Prefs.saveStations(this, st)
                    }
                    itemStation = map
                    printTiming = timing
                    lastSettingsAt = now
                    log("已同步設定：${stations.size} 個區域、${itemStation.size} 個品項")
                    Prefs.setStatus(this, true, "已同步設定")
                }

                val orders = FirestoreApi.fetchRecentOrders(20)
                orders.filter { it.createdAt > now - 30 * 60 * 1000L }
                    .sortedBy { it.createdAt }
                    .forEach { printOrder(it) }

                updateNotification()
            } catch (e: Exception) {
                Prefs.setStatus(this, false, e.message ?: "連線錯誤")
                log("連線錯誤：${e.message}")
            }
            try {
                Thread.sleep(4000)
            } catch (_: InterruptedException) {
                break
            }
        }
    }

    private fun printOrder(order: PrintOrder) {
        if (!shouldPrint(order)) return
        val printers = Prefs.printers(this)
        if (printers.isEmpty()) {
            log("有訂單 #${order.number} 但尚未設定印表機")
            return
        }

        val groups = order.items.groupBy { itemStation[it.name] ?: stations.firstOrNull()?.id ?: "kitchen" }
        var printed = 0
        printers.forEach { printer ->
            if (Prefs.isPrinted(this, order.id, printer.id)) return@forEach
            val targetItems = if (printer.stationId == "all") {
                order.items
            } else {
                groups[printer.stationId] ?: emptyList()
            }
            if (targetItems.isEmpty()) return@forEach
            val isCounter = printer.stationId == "all"
            val stationName = if (isCounter) "櫃台" else Prefs.stationName(this, printer.stationId)
            val bmp = if (isCounter) {
                EscPos.counterTicket(order)
            } else {
                EscPos.ticket(order.copy(items = targetItems), stationName)
            }
            val err = BtPrinter.print(this, printer.mac, EscPos.toBytes(bmp))
            if (err == null) {
                printed++
                Prefs.markPrinted(this, order.id, printer.id)
                log("已列印 #${order.number} → ${printer.name}（${stationName}）")
            } else {
                log("列印失敗 #${order.number} → ${printer.name}：$err（下次自動重試）")
            }
        }
        if (printed > 0) {
            handled++
            Prefs.setHandled(this, handled)
        }
    }

    private fun updateNotification() {
        val text = "已處理 $handled 筆 · " +
            SimpleDateFormat("HH:mm:ss", Locale.TAIWAN).format(Date())
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.notify(1, buildNotification(text))
    }

    private fun buildNotification(text: String): Notification {
        return NotificationCompat.Builder(this, CHANNEL)
            .setContentTitle("創峰出單中繼")
            .setContentText(text)
            .setSmallIcon(android.R.drawable.stat_sys_download_done)
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
    }

    private fun createChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (nm.getNotificationChannel(CHANNEL) == null) {
                nm.createNotificationChannel(
                    NotificationChannel(CHANNEL, "出單中繼", NotificationManager.IMPORTANCE_LOW)
                )
            }
        }
    }

    private fun log(line: String) {
        val stamped = "${SimpleDateFormat("HH:mm:ss", Locale.TAIWAN).format(Date())} $line"
        Prefs.log(this, stamped)
        sendBroadcast(Intent(ACTION_LOG).setPackage(packageName))
    }

    private fun shouldPrint(order: PrintOrder): Boolean {
        if (order.status == "cancelled") return false
        val accepted = order.status != "pending"
        return when (printTiming) {
            "immediate" -> true
            "after_accept_or_paid" -> accepted || order.paid
            else -> order.diningType.contains("內用") || accepted || order.paid
        }
    }
}