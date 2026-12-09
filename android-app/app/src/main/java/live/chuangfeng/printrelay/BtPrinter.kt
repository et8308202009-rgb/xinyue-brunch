package live.chuangfeng.printrelay

import android.annotation.SuppressLint
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothSocket
import android.content.Context
import java.util.UUID

object BtPrinter {
    private val SPP: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")

    /** 回傳 null 表示成功，否則回傳錯誤訊息。 */
    @SuppressLint("MissingPermission")
    fun print(context: Context, mac: String, data: ByteArray): String? {
        val manager = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
            ?: return "藍牙不可用"
        val adapter = manager.adapter ?: return "此裝置沒有藍牙"
        if (!adapter.isEnabled) return "藍牙未開啟"
        val device = try {
            adapter.getRemoteDevice(mac.trim())
        } catch (e: Exception) {
            return "MAC 格式錯誤：$mac"
        }
        var socket: BluetoothSocket? = null
        return try {
            adapter.cancelDiscovery()
            socket = device.createRfcommSocketToServiceRecord(SPP)
            socket.connect()
            socket.outputStream.write(data)
            socket.outputStream.flush()
            Thread.sleep(500)
            null
        } catch (e: Exception) {
            "列印失敗：${e.message ?: e.javaClass.simpleName}"
        } finally {
            try {
                socket?.close()
            } catch (_: Exception) {
            }
        }
    }
}
