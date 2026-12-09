package live.chuangfeng.printrelay

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import java.io.ByteArrayOutputStream

/**
 * 把票券內容畫成點陣圖，再轉成 ESC/POS 的 GS v 0 指令。
 * 用點陣圖的原因：中文（繁體）不需要印表機內建字型，任何 80mm 機型都能印。
 */
object EscPos {
    private const val WIDTH = 576 // 80mm @ 203dpi

    private data class Ln(
        val text: String,
        val size: Float,
        val bold: Boolean = false,
        val align: Paint.Align = Paint.Align.LEFT,
        val gapAfter: Float = 6f
    )

    fun ticket(order: PrintOrder, stationName: String): Bitmap {
        val lines = mutableListOf<Ln>()
        lines.add(Ln("【$stationName】", 36f, true, Paint.Align.CENTER, 10f))
        lines.add(Ln("#${order.number}", 44f, true, Paint.Align.CENTER, 6f))
        val meta = buildString {
            append(order.diningType.ifBlank { "內用" })
            if (order.table.isNotBlank()) append(" · ").append(order.table)
        }
        lines.add(Ln(meta, 30f, true, Paint.Align.CENTER, 6f))
        lines.add(Ln("------------------------------", 26f, false, Paint.Align.CENTER, 8f))
        order.items.forEach { item ->
            lines.add(Ln("${item.name}  x${item.qty}", 34f, true))
        }
        if (order.note.isNotBlank()) {
            lines.add(Ln("------------------------------", 26f, false, Paint.Align.CENTER, 8f))
            lines.add(Ln("備註：${order.note}", 30f, true))
        }
        lines.add(Ln("------------------------------", 26f, false, Paint.Align.CENTER, 8f))
        lines.add(Ln("請依單製作", 26f, false, Paint.Align.CENTER, 0f))
        return render(lines)
    }

    fun counterTicket(order: PrintOrder): Bitmap {
        val lines = mutableListOf<Ln>()
        lines.add(Ln("【櫃台】", 34f, true, Paint.Align.CENTER, 8f))
        lines.add(Ln("#${order.number}", 44f, true, Paint.Align.CENTER, 6f))
        val meta = buildString {
            append(order.diningType.ifBlank { "內用" })
            if (order.table.isNotBlank()) append(" · ").append(order.table)
        }
        lines.add(Ln(meta, 30f, true, Paint.Align.CENTER, 6f))
        if (order.customer.isNotBlank()) {
            lines.add(Ln("顧客：${order.customer}${if (order.phone.isNotBlank()) " (${order.phone})" else ""}", 26f, false, Paint.Align.CENTER, 6f))
        }
        lines.add(Ln("------------------------------", 26f, false, Paint.Align.CENTER, 8f))
        order.items.forEach { item ->
            val amount = if (item.price > 0) "   $${item.price * item.qty}" else ""
            lines.add(Ln("${item.name} x${item.qty}$amount", 30f))
        }
        lines.add(Ln("------------------------------", 26f, false, Paint.Align.CENTER, 8f))
        if (order.total > 0) {
            lines.add(Ln("合計 NT$ ${order.total}", 34f, true, Paint.Align.CENTER, 8f))
        }
        lines.add(Ln(if (order.paid) "💰 已付款" else "⚠️ 未付款（請收款）", 30f, true, Paint.Align.CENTER, 6f))
        if (order.note.isNotBlank()) {
            lines.add(Ln("備註：${order.note}", 26f, false, Paint.Align.CENTER, 6f))
        }
        return render(lines)
    }

    fun sample(title: String): Bitmap {
        val lines = listOf(
            Ln("創峰出單中繼", 36f, true, Paint.Align.CENTER, 10f),
            Ln("測試列印 OK", 34f, true, Paint.Align.CENTER, 8f),
            Ln("區域：$title", 30f, false, Paint.Align.CENTER, 8f),
            Ln("中文點陣圖列印正常", 30f, false, Paint.Align.CENTER, 8f),
            Ln("1234567890", 30f, false, Paint.Align.CENTER, 0f)
        )
        return render(lines)
    }

    private fun render(lines: List<Ln>): Bitmap {
        val body = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.BLACK
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.NORMAL)
        }
        // 先換行，計算總高度
        val wrapped = mutableListOf<Ln>()
        val pad = 10f
        lines.forEach { ln ->
            body.textSize = ln.size
            body.typeface = Typeface.create(Typeface.SANS_SERIF, if (ln.bold) Typeface.BOLD else Typeface.NORMAL)
            val maxW = WIDTH - pad * 2
            var cur = StringBuilder()
            for (ch in ln.text) {
                val test = cur.toString() + ch
                if (body.measureText(test) > maxW && cur.isNotEmpty()) {
                    wrapped.add(ln.copy(text = cur.toString()))
                    cur = StringBuilder().append(ch)
                } else {
                    cur.append(ch)
                }
            }
            wrapped.add(ln.copy(text = cur.toString()))
        }

        var height = pad.toInt()
        wrapped.forEach { ln ->
            height += (ln.size * 1.35f + ln.gapAfter).toInt()
        }
        height += pad.toInt()
        if (height < 80) height = 80

        val bmp = Bitmap.createBitmap(WIDTH, height, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        canvas.drawColor(Color.WHITE)
        var y = pad
        wrapped.forEach { ln ->
            val p = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = Color.BLACK
                textSize = ln.size
                typeface = Typeface.create(Typeface.SANS_SERIF, if (ln.bold) Typeface.BOLD else Typeface.NORMAL)
                textAlign = ln.align
            }
            val x = when (ln.align) {
                Paint.Align.CENTER -> WIDTH / 2f
                Paint.Align.RIGHT -> WIDTH - pad
                else -> pad
            }
            canvas.drawText(ln.text, x, y + ln.size, p)
            y += ln.size * 1.35f + ln.gapAfter
        }
        return bmp
    }

    /** ESC @ + GS v 0 + bitmap + cut */
    fun toBytes(bmp: Bitmap): ByteArray {
        val out = ByteArrayOutputStream()
        out.write(byteArrayOf(0x1B, 0x40)) // init

        val width = bmp.width
        val height = bmp.height
        val bytesPerRow = (width + 7) / 8
        out.write(byteArrayOf(0x1D, 0x76, 0x30, 0x00)) // GS v 0
        out.write(byteArrayOf((bytesPerRow and 0xFF).toByte(), ((bytesPerRow shr 8) and 0xFF).toByte()))
        out.write(byteArrayOf((height and 0xFF).toByte(), ((height shr 8) and 0xFF).toByte()))

        val row = ByteArray(bytesPerRow)
        for (yy in 0 until height) {
            java.util.Arrays.fill(row, 0.toByte())
            for (xx in 0 until width) {
                val pixel = bmp.getPixel(xx, yy)
                val r = Color.red(pixel)
                val g = Color.green(pixel)
                val b = Color.blue(pixel)
                val lum = (r * 299 + g * 587 + b * 114) / 1000
                if (lum < 128) {
                    row[xx / 8] = (row[xx / 8].toInt() or (0x80 shr (xx % 8))).toByte()
                }
            }
            out.write(row)
        }
        out.write(byteArrayOf(0x0A, 0x0A, 0x0A))
        out.write(byteArrayOf(0x1D, 0x56, 0x00)) // full cut
        return out.toByteArray()
    }
}
