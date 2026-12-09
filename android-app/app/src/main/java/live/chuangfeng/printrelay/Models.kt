package live.chuangfeng.printrelay

data class PrintItem(val name: String, val qty: Int)

data class PrintOrder(
    val id: String,
    val number: String,
    val createdAt: Long,
    val diningType: String,
    val table: String,
    val note: String,
    val status: String,
    val items: List<PrintItem>
)

data class PrinterCfg(
    val id: String,
    val name: String,
    val mac: String,
    val stationId: String
)

data class Station(val id: String, val name: String)
