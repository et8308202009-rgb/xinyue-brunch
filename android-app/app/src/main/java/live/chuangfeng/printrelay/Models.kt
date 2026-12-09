package live.chuangfeng.printrelay

data class PrintItem(val name: String, val qty: Int, val price: Int = 0)

data class PrintOrder(
    val id: String,
    val number: String,
    val createdAt: Long,
    val diningType: String,
    val table: String,
    val note: String,
    val status: String,
    val items: List<PrintItem>,
    val total: Int = 0,
    val customer: String = "",
    val phone: String = "",
    val paid: Boolean = false
)

data class PrinterCfg(
    val id: String,
    val name: String,
    val mac: String,
    val stationId: String
)

data class Station(val id: String, val name: String)
