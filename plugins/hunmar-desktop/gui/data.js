// Only predefined evidence files under a shell-safe run name may be opened.
const RUN = /^\.runs\/[A-Za-z0-9][A-Za-z0-9_.-]*(?:\/run)?$/
const SIDES = ["A", "B"]
const PHASES = ["planning", "building", "checking", "reviewing", "repairing", "proposing", "gate"]
const LIMIT = 1024 * 1024
const text = value => typeof value === "string" && value.trim().length > 0
const sha = value => typeof value === "string" && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value)
const emptySide = () => ({ sha: "", passed: null, patch: "", log: "", reviews: [], proposal: null })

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

function blankRound(path, round, latestRound, base) {
  return {
    path, round, latestRound, base, landed: null, aborted: false, request: null, flow: null,
    sides: { A: emptySide(), B: emptySide() }, reviewed: false, warning: "",
  }
}

function attachProposal(run, proposal) {
  const count = value => Number.isSafeInteger(value) && value >= 0
  if (proposal?.round !== run.round || proposal.base !== run.base || !run.reviewed) {
    throw Error("Proposal does not match this review round")
  }
  for (const side of SIDES) {
    const item = proposal.candidates?.[side]
    const candidate = run.sides[side]
    if (item?.sha !== candidate.sha || ![item.files, item.additions, item.deletions, item.findings].every(count)
        || !Array.isArray(item.risks) || !item.risks.every(text)
        || item.findings !== candidate.reviews.reduce((sum, review) => sum + review.bugs.length, 0)) {
      throw Error("Stale or incomplete proposal for candidate " + side)
    }
  }
  for (const side of SIDES) run.sides[side].proposal = proposal.candidates[side]
}

async function readRound(fs, run) {
  try {
    const folder = run.path + "/round-" + run.round + "/"
    const entries = await read(fs, folder + "candidates.json", true)
    if (entries === undefined) throw Error("Round " + run.round + " has no results yet. Refresh after checks finish.")
    for (const side of SIDES) {
      const entry = entries?.[side]
      if (!sha(entry?.sha) || typeof entry.passed !== "boolean") throw Error("Incomplete candidate " + side)
      run.sides[side].sha = entry.sha
      run.sides[side].passed = entry.passed
    }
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
    const request = await read(fs, folder + "request.json", true)
    if (request !== undefined) {
      if (run.round !== 1 || !SIDES.includes(request?.side) || !text(request.reason)
          || request.sha !== run.sides[request.side].sha) throw Error("Change request mismatch")
      run.request = request
    }
    const proposal = await read(fs, folder + "proposal.json", true)
    if (proposal !== undefined) attachProposal(run, proposal)
  } catch (error) {
    run.warning = error.message || "Cannot load round evidence"
  }
}

// The newest directory always owns the landing gate, even before checks finish.
// Previous evidence is optional and cannot change that gate in either direction.
async function load(fs, path) {
  if (typeof path !== "string" || !RUN.test(path)) throw Error("Invalid run path")
  const run = { ...blankRound(path, 0, 0, ""), title: "", branch: "", target: "", plan: "", previous: null }
  try {
    const state = await read(fs, path + "/run.json")
    if (!sha(state?.base) || !text(state.branch) || !text(state.repo) || typeof state.title !== "string") {
      throw Error("Invalid run metadata")
    }
    run.title = state.title
    run.branch = state.branch
    run.target = state.repo // Compare metadata only. Never open this path or use it as the working directory.
    run.base = state.base
    if ((await fs.StatAsync(path + "/round-2")).exists) {
      run.round = run.latestRound = 2
      run.previous = blankRound(path, 1, 2, run.base)
    } else if ((await fs.StatAsync(path + "/round-1")).exists) {
      run.round = run.latestRound = 1
    }
    if (run.round) await readRound(fs, run)
    if (run.previous) await readRound(fs, run.previous)
    const flow = await read(fs, path + "/flow.json", true)
    if (flow !== undefined) {
      if (!PHASES.includes(flow?.phase) || ![1, 2].includes(flow.round)
          || !Array.isArray(flow.models) || flow.models.length !== 4 || !flow.models.every(text)
          || !(flow.error === null || text(flow.error))) throw Error("Invalid workflow state")
      run.flow = flow
      if (flow.phase === "gate" && (flow.round !== run.round || !run.sides.A.proposal)) {
        throw Error("Review gate requires a current proposal")
      }
    }
    const landed = await read(fs, path + "/landed.json", true)
    const aborted = await read(fs, path + "/aborted.json", true)
    if (aborted !== undefined) {
      if (aborted?.base !== run.base || landed !== undefined) throw Error("Abort record mismatch")
      run.aborted = true
    }
    if (landed !== undefined) {
      if (!run.round || !SIDES.includes(landed?.side) || landed.base !== run.base ||
          !sha(landed.sha) || landed.sha !== run.sides[landed.side].sha) {
        throw Error("Landing record mismatch")
      }
      run.landed = landed.side
    }
    if (stages(run).length) {
      // A plan is optional, untrusted display text. Never parse links or let a
      // missing, unreadable or oversized preview affect a decision.
      const plan = await read(fs, path + "/plan.md", true).catch(() => "")
      if (plan) {
        const preview = plan.trim().replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, "")
        run.plan = preview.length > 560 ? preview.slice(0, 560) + "…" : preview
      }
    }
  } catch (error) {
    run.warning = error.message || "Cannot load run evidence"
  }
  return run
}

function unfinished(run) {
  return !!run.flow && run.flow.phase !== "gate" && !run.flow.error
}

function stages(run) {
  if (run.aborted || run.landed || (run.round && !unfinished(run) && !run.flow?.error)) return []
  const start = run.flow?.round === 2 ? ["repairing"] : ["planning", "building"]
  return [...start, "checking", "reviewing", "proposing", "gate"]
}

// A valid command can survive a change to its target, proposal or reviews. Check
// those separately before launching. History is never part of a current decision.
function sameEvidence(run, fresh) {
  return run.base === fresh.base && run.target === fresh.target && run.branch === fresh.branch
    && run.title === fresh.title && run.round === fresh.round
    && JSON.stringify(run.flow) === JSON.stringify(fresh.flow)
    && JSON.stringify(run.request) === JSON.stringify(fresh.request)
    && SIDES.every(side => {
      const a = run.sides[side], b = fresh.sides[side]
      return a.sha === b.sha && a.passed === b.passed && a.patch === b.patch && a.log === b.log
        && JSON.stringify(a.reviews) === JSON.stringify(b.reviews)
        && JSON.stringify(a.proposal) === JSON.stringify(b.proposal)
    })
}

// Both the PTY and the optional copy action use this allowlist. Never interpolate
// task text, model names, target directories or feedback into a command.
function commandArgs(action, run, side) {
  if (!run || run.warning || run.landed || run.aborted
      || ![0, 1, 2].includes(run.round) || run.round !== run.latestRound
      || !sha(run.base) || typeof run.path !== "string" || !RUN.test(run.path)) return null
  const args = ["-m", "factory", action, run.path]
  // A saved phase survives a crash. The CLI writer lock decides whether recovery can start.
  if (action === "abort") return args
  if (action === "advance") return run.request || !run.reviewed || run.flow?.error || unfinished(run) ? args : null
  if (unfinished(run) || run.request || run.flow?.error || !run.round || !SIDES.includes(side)) return null
  const item = run.sides[side]
  if (!sha(item.sha) || typeof item.passed !== "boolean") return null
  const allowed = action === "land" ? run.reviewed === true && item.passed
    : action === "changes" && run.round === 1
  return allowed ? [...args, side, "--expect-round", String(run.round), "--expect-sha", item.sha] : null
}

function canLand(run, side) {
  return !!commandArgs("land", run, side)
}

function landingCommand(run, side) {
  const args = commandArgs("land", run, side)
  return args ? "python " + args.join(" ") : ""
}

function summary(run) {
  const items = SIDES.map(side => run.sides[side])
  if (items.some(item => item.passed === null)) return "Checks incomplete"
  const passing = items.filter(item => item.passed).length + "/2 passed"
  if (!run.reviewed) return passing + " · Unreviewed"
  let count = 0
  for (const item of items) for (const report of item.reviews) count += report.bugs.length
  return passing + " · " + count + (count === 1 ? " finding" : " findings")
}

module.exports = { discover, load, unfinished, stages, sameEvidence, commandArgs, canLand, landingCommand, summary }
