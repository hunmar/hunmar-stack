// Only predefined evidence files under a shell-safe run name may be opened.
const RUN = /^\.runs\/[A-Za-z0-9][A-Za-z0-9_.-]*(?:\/run)?$/
const SIDES = ["A", "B"]
const LIMIT = 1024 * 1024
const text = value => typeof value === "string" && value.trim().length > 0
const sha = value => typeof value === "string" && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value)
const emptySide = () => ({ sha: "", passed: null, patch: "", log: "", reviews: [] })

async function discover(fs) {
  const found = []
  for (const entry of await fs.ListDirAsync(".runs")) {
    const root = ".runs/" + entry.name
    if (!entry.isDir || entry.name.includes("/") || !RUN.test(root)) continue
    for (const path of [root, root + "/run"]) {
      const file = await fs.StatAsync(path + "/run.json")
      if (file.exists && !file.isDir) {
        const modified = path === root ? entry.modified : (await fs.StatAsync(path)).modified
        found.push({ path, modified: modified || entry.modified })
        break
      }
    }
  }
  return found.sort((a, b) => b.modified - a.modified).map(entry => entry.path)
}

async function read(fs, path, optional = false) {
  const stat = await fs.StatAsync(path)
  if (optional && !stat.exists) return undefined
  if (!stat.exists || stat.isDir) throw Error("Missing file " + path)
  if (stat.size > LIMIT) throw Error("File exceeds 1 MiB " + path)
  const result = await fs.ReadFileAsync(path)
  if (result.error || !text(result.text) || result.text.length > LIMIT) {
    throw Error("Cannot display " + path)
  }
  if (!path.endsWith(".json")) return result.text
  try {
    return JSON.parse(result.text)
  } catch {
    throw Error("Invalid JSON in " + path)
  }
}

function validReview(item, candidate) {
  return item?.sha === candidate.sha && text(item.summary) && Array.isArray(item.bugs)
    && item.bugs.every(bug => text(bug?.steps) && text(bug.actual) && text(bug.expected))
}

function attachReviews(run, reports) {
  if (!Array.isArray(reports) || reports.length !== 2) throw Error("Two reviews required")
  const models = new Set()
  for (const item of reports) {
    const model = text(item?.model) && item.model.split("#")[0].trim()
    if (!model || models.has(model)) throw Error("Two distinct reviewer models required")
    models.add(model)
    if (Object.keys(item.report || {}).length !== 2 ||
        !SIDES.every(side => validReview(item.report[side], run.sides[side]))) {
      throw Error("Stale or incomplete reviews for the current round")
    }
  }
  for (const side of SIDES) {
    run.sides[side].reviews = reports.map(({ model, report }) => {
      const { summary, bugs } = report[side]
      return { model, summary, bugs: bugs.map(({ steps, actual, expected }) => ({ steps, actual, expected })) }
    })
  }
  run.reviewed = true
}

async function load(fs, path) {
  if (typeof path !== "string" || !RUN.test(path)) throw Error("Invalid run path")
  const run = {
    path, title: "", branch: "", base: "", round: 0, landed: null,
    sides: { A: emptySide(), B: emptySide() }, reviewed: false, warning: "",
  }
  try {
    const state = await read(fs, path + "/run.json")
    if (!sha(state?.base) || !text(state.branch) || typeof state.title !== "string") {
      throw Error("Invalid run metadata")
    }
    run.title = state.title
    run.branch = state.branch
    run.base = state.base
    const landed = await read(fs, path + "/landed.json", true)
    if (landed !== undefined) {
      if (!SIDES.includes(landed?.side) || landed.base !== run.base) throw Error("Invalid landing record")
      run.landed = landed.side
    }
    // A partial round 2 must never fall back to round 1's passing results.
    for (const number of [2, 1]) {
      if ((await fs.StatAsync(path + "/round-" + number)).exists) {
        run.round = number
        break
      }
    }
    if (!run.round && !run.landed) return run
    if (!run.round) throw Error("Missing round for landed commit")
    const folder = path + "/round-" + run.round + "/"
    const entries = await read(fs, folder + "candidates.json")
    for (const side of SIDES) {
      const entry = entries?.[side]
      if (!sha(entry?.sha) || typeof entry.passed !== "boolean") throw Error("Incomplete candidate " + side)
      run.sides[side].sha = entry.sha
      run.sides[side].passed = entry.passed
    }
    if (run.landed && landed.sha !== run.sides[run.landed].sha) throw Error("Landing record mismatch")
    for (const side of SIDES) {
      for (const ext of ["patch", "log"]) {
        try {
          run.sides[side][ext] = await read(fs, folder + side + "." + ext)
        } catch (error) {
          run.warning = error.message
        }
      }
    }
    const reports = await read(fs, folder + "reviews.json", true)
    if (reports !== undefined) attachReviews(run, reports)
  } catch (error) {
    run.warning = error.message || "Cannot load run evidence"
  }
  return run
}

// The interactive CLI still verifies the patch and branch and requires human approval.
function canLand(run, side) {
  return SIDES.includes(side) && run?.reviewed === true && !run.warning && !run.landed
    && RUN.test(run.path) && run.sides[side].passed === true
}

module.exports = { discover, load, canLand }
