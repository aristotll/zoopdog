// Build a parallel view from the same tokenizer and pronunciation renderer, without moving the
// ordinary result or changing which dialects are enabled. Narrow displays select one column.
const comparison = document.createElement("section")
comparison.className = "zd-compare"
comparison.setAttribute("aria-label", "Dialect pronunciation comparison")
comparison.hidden = true
pageElement("#output-row").after(comparison)

/** @type {string} */
let comparisonDialect = "hanoi"
/** @type {string | null} */
let comparisonInput = null
let comparisonLimit = 80
function updateDialectComparison() {
  const showing = document.documentElement.dataset.zdView === "dialect-compare"
  comparison.hidden = !showing
  if (!showing) {
    requestAnimationFrame(drawTonesAndGradients)
    return
  }

  const active = dialects.filter(dialect => pageElement(`.button[dialect=${dialect}]`).classList.contains("on"))
  if (!active.length) return
  const input = pageInput().value
  if (comparisonInput !== input) {
    comparisonInput = input
    comparisonLimit = 80
  }
  const units = (input.normalize().match(wordUnitsRegex) || []).filter(unit => unit.trim())
  comparison.replaceChildren()
  if (!units.length) {
    comparison.textContent = "Type Vietnamese text above to compare pronunciations."
    return
  }

  if (!active.some(dialect => dialect === comparisonDialect)) comparisonDialect = active[0]
  const label = document.createElement("label")
  label.textContent = "Dialect on a narrow screen "
  const selector = document.createElement("select")
  label.append(selector)
  comparison.append(label)
  const dialectName = (/** @type {string} */ id) => pageElement(`.button[dialect=${id}]`).textContent?.trim() || id
  active.forEach(dialect => selector.add(new Option(dialectName(dialect), dialect)))
  selector.value = comparisonDialect

  const wrapper = document.createElement("div")
  wrapper.className = "zd-compare-scroll"
  const table = document.createElement("table")
  table.createCaption().textContent = "The same input segment in each selected dialect"
  const head = table.createTHead().insertRow()
  /** @param {HTMLTableRowElement} row @param {string} text @param {"col"|"row"} scope */
  const heading = (row, text, scope) => {
    const th = document.createElement("th")
    th.scope = scope
    th.textContent = text
    row.append(th)
    return th
  }
  heading(head, "Input", "col")
  active.forEach(dialect => {
    const column = heading(head, dialectName(dialect), "col")
    column.lang = "vi"
    column.dataset.zdDialect = dialect
  })
  const body = table.createTBody()
  units.slice(0, comparisonLimit).forEach(token => {
    const row = body.insertRow()
    heading(row, token, "row").lang = "vi"
    const pronunciations = pronunciationGuide(token)
    active.forEach(dialect => {
      const cell = row.insertCell()
      cell.dataset.zdDialect = dialect
      // The same engine-markup path as the original pronunciation pane.
      cell.innerHTML = pronunciations[dialect].zd
    })
  })
  wrapper.append(table)
  comparison.append(wrapper)
  if (units.length > comparisonLimit) {
    const more = document.createElement("button")
    more.type = "button"
    more.textContent = `Show more segments (${comparisonLimit}/${units.length})`
    more.addEventListener("click", () => {
      const nextRow = comparisonLimit
      comparisonLimit += 80
      updateDialectComparison()
      const added = comparison.querySelectorAll("tbody tr")[nextRow]
      if (added instanceof HTMLElement) { added.tabIndex = -1; added.focus() }
    })
    comparison.append(more)
  }
  const showColumn = () => {
    comparisonDialect = selector.value
    comparison.querySelectorAll("[data-zd-dialect]").forEach(cell => {
      cell.toggleAttribute("data-zd-selected", cell.getAttribute("data-zd-dialect") === comparisonDialect)
    })
    requestAnimationFrame(drawTonesAndGradients)
  }
  selector.addEventListener("change", showColumn)
  showColumn()
}

document.addEventListener("zd:view-change", updateDialectComparison)
document.addEventListener("zd:look-change", () => { if (!comparison.hidden) requestAnimationFrame(drawTonesAndGradients) })
document.addEventListener("zd:text-size-change", () => { if (!comparison.hidden) requestAnimationFrame(drawTonesAndGradients) })
document.getElementById("toggle-row")?.addEventListener("click", () => queueMicrotask(updateDialectComparison))
matchMedia("(max-width: 650px)").addEventListener("change", () => {
  if (!comparison.hidden) requestAnimationFrame(drawTonesAndGradients)
})
/** @type {ReturnType<typeof setTimeout> | undefined} */
let comparisonTimer
pageInput().addEventListener("input", () => {
  clearTimeout(comparisonTimer)
  if (document.documentElement.dataset.zdView === "dialect-compare") {
    comparisonTimer = setTimeout(updateDialectComparison, 100)
  }
})
document.addEventListener("DOMContentLoaded", updateDialectComparison)
