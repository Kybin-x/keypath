// 每页重新构造查询，调用方必须提供稳定排序（含唯一键）。
export async function fetchAllRows(query, pageSize = 500) {
  const rows = []
  for (;;) {
    const { data, error } = await query().range(rows.length, rows.length + pageSize - 1)
    if (error) throw error
    if (!data?.length) return rows
    rows.push(...data)
  }
}
