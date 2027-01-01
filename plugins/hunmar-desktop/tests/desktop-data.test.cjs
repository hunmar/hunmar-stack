const test = require("node:test")
const assert = require("node:assert/strict")
const { discover, load, canLand, landingCommand, commandArgs, stages, summary } = require("../gui/data.js")

const path = ".runs/task"
const folder = path + "/round-1/"
const base = "0".repeat(40)
const a = "a".repeat(40)
const b = "b".repeat(40)

function workspace() {
  const reports = ["provider/one", "provider/two"].map(model => ({
    model,
    report: {
      A: { sha: a, summary: "Passing", bugs: [] },
      B: { sha: b, summary: "Wrong answer", bugs: [{ steps: "Add one", expected: "2", actual: "3" }] },
    },
  }))
  const files = {
    [path + "/run.json"]: { title: "Add", repo: "../../secret", branch: "main", base },
    [folder + "candidates.json"]: { A: { sha: a, builder: 1, passed: true }, B: { sha: b, builder: 2, passed: false } },
    [folder + "reviews.json"]: reports,
    [folder + "A.log"]: "pass", [folder + "B.log"]: "fail",
    [folder + "A.patch"]: "first", [folder + "B.patch"]: "second",
  }
  const dirs = { [path]: 8, [path + "/round-1"]: 9 }
  const reads = []
  return {
    dirs, files, reads, reports,
    async ListDirAsync(root) {
      assert.equal(root, ".runs")
      return Object.keys(dirs).filter(dir => dir.split("/").length === 2)
        .map(dir => ({ name: dir.slice(6), path: dir, modified: dirs[dir], isDir: true }))
    },
    async StatAsync(file) {
      return { exists: file in files || file in dirs, isDir: file in dirs, modified: dirs[file], size: files[file]?.length || 0 }
    },
    async ReadFileAsync(file) {
      reads.push(file)
      return { text: typeof files[file] === "string" ? files[file] : JSON.stringify(files[file]) }
    },
  }
}

test("discover nested demos and direct runs by newest directory, excluding unsafe paths", async () => {
  const fs = workspace()
  Object.assign(fs.dirs, { ".runs/demo": 1, ".runs/demo/run": 10, ".runs/a;exit": 9, ".runs/other": 11 })
  fs.files[".runs/demo/run/run.json"] = {}
  fs.files[".runs/a;exit/run.json"] = {}
  assert.deepEqual(await discover(fs), [".runs/demo/run", path])
  for (const bad of [".runs/../run", ".runs/f;id", ".runs/evil\n", path + "/builder-1", "/tmp/path"]) {
    await assert.rejects(load(fs, bad), /Invalid run path/)
  }
  assert.deepEqual(fs.reads, [])
})

test("only public evidence is opened, only a passing candidate can land once", async () => {
  const fs = workspace()
  const run = await load(fs, path)
  assert.deepEqual(fs.reads.sort(), Object.keys(fs.files).sort())
  assert.equal(run.warning, "")
  assert.equal(run.sides.A.patch, "first")
  assert.equal(run.sides.B.reviews[1].bugs[0].expected, "2")
  assert.equal("builder" in run.sides.A, false)
  assert.equal(canLand(run, "A"), true)
  assert.equal(canLand(run, "B"), false)
  assert.equal(canLand(run, "A;exit"), false)
  fs.files[path + "/landed.json"] = { side: "A", base, sha: a }
  const landed = await load(fs, path)
  assert.equal(landed.landed, "A")
  assert.equal(canLand(landed, "A"), false)
})

test("an unfinished second round invalidates earlier checks and reviews", async () => {
  const fs = workspace()
  fs.dirs[path + "/round-2"] = 15
  const run = await load(fs, path)
  assert.equal(run.round, 2)
  assert.equal(run.sides.A.passed, null)
  assert.match(run.warning, /Round 2 has no results/)
  assert.equal(run.previous.sides.A.passed, true)
  assert.equal(canLand(run.previous, "A"), false)
  assert.equal(landingCommand(run.previous, "A"), "")
  assert.equal(summary(run), "Checks incomplete")
  assert.equal(canLand(run, "A"), false)
})

test("both reviewers must cover both exact commits with complete findings", async () => {
  for (const invalidate of [
    reports => reports.pop(),
    reports => { reports[0].model = "provider/two#high" },
    reports => { reports[1].report.B.sha = a },
    reports => { reports[0].report.A.summary = " " },
    reports => { delete reports[0].report.B.bugs[0].steps },
    reports => { reports[1].report.C = {} },
  ]) {
    const fs = workspace()
    invalidate(fs.reports)
    const run = await load(fs, path)
    assert.ok(run.warning)
    assert.equal(run.reviewed, false)
    assert.equal(canLand(run, "A"), false)
  }
})

test("skip oversized evidence before opening it and retain other results", async () => {
  const fs = workspace()
  fs.files[folder + "A.patch"] = "x".repeat(1024 * 1024 + 1)
  const run = await load(fs, path)
  assert.match(run.warning, /exceeds/)
  assert.equal(fs.reads.includes(folder + "A.patch"), false)
  assert.equal(run.sides.A.log, "pass")
  assert.equal(canLand(run, "A"), false)
})

function repair() {
  const fs = workspace()
  const round2 = path + "/round-2/"
  fs.dirs[path + "/round-2"] = 15
  for (const [file, contents] of Object.entries(fs.files)) {
    if (file.startsWith(folder)) fs.files[file.replace(folder, round2)] = structuredClone(contents)
  }
  const current = fs.files[round2 + "candidates.json"]
  // The previous A is now B. Both sides pass, including the repaired change.
  current.B = current.A
  current.A = { sha: "c".repeat(40), builder: 2, passed: true }
  fs.files[round2 + "A.patch"] = "repaired"
  for (const review of fs.files[round2 + "reviews.json"]) {
    review.report.B = review.report.A
    review.report.A = { sha: current.A.sha, summary: "Rechecked", bugs: [] }
  }
  return fs
}

test("round history keeps separate evidence, counts and no landing shortcut after a shuffle", async () => {
  const run = await load(repair(), path)
  assert.equal(run.round, 2)
  assert.equal(run.previous.round, 1)
  assert.equal(run.previous.sides.A.patch, "first")
  assert.equal(run.sides.A.patch, "repaired")
  assert.equal(summary(run.previous), "1/2 passed · 2 findings")
  assert.equal(summary(run), "2/2 passed · 0 findings")
  assert.equal(landingCommand(run.previous, "A"), "")
  assert.equal(landingCommand(run, "B"), "python -m factory land .runs/task B --expect-round 2 --expect-sha " + a)
  assert.equal(landingCommand(run, "A;exit"), "")
  assert.equal(landingCommand(run, "A").endsWith("c".repeat(40)), true)
})

test("a corrupt earlier round does not prevent review of the current one", async () => {
  const fs = repair()
  delete fs.files[folder + "candidates.json"]
  const run = await load(fs, path)
  assert.ok(run.previous.warning)
  assert.equal(canLand(run, "A"), true)
  assert.equal(landingCommand(run.previous, "A"), "")
})

test("a receipt applies only to the current round and blocks repeat commands", async () => {
  const fs = repair()
  fs.files[path + "/landed.json"] = { side: "B", base, sha: a }
  const run = await load(fs, path)
  assert.equal(run.landed, "B")
  assert.equal(run.previous.landed, null)
  assert.equal(landingCommand(run, "B"), "")
  fs.files[path + "/landed.json"].sha = b
  const mismatch = await load(fs, path)
  assert.match(mismatch.warning, /mismatch/)
  assert.equal(landingCommand(mismatch, "A"), "")
})

function managed() {
  const fs = workspace()
  fs.files[folder + "proposal.json"] = {
    round: 1, base, candidates: {
      A: { sha: a, files: 1, additions: 2, deletions: 1, risks: ["Removed lines"], findings: 0 },
      B: { sha: b, files: 2, additions: 4, deletions: 0, risks: [], findings: 2 },
    },
  }
  fs.files[path + "/flow.json"] = { phase: "gate", models: ["one", "two", "three", "four"], round: 1, error: null }
  return fs
}

function assertClosed(run) {
  for (const action of ["land", "changes", "abort", "advance"]) {
    assert.equal(commandArgs(action, run, "A"), null, action)
  }
}

function assertRecoverable(run) {
  assert.equal(canLand(run, "A"), false)
  assert.equal(commandArgs("changes", run, "A"), null)
  assert.deepEqual(commandArgs("advance", run), ["-m", "factory", "advance", path])
  assert.deepEqual(commandArgs("abort", run), ["-m", "factory", "abort", path])
}

test("show the managed phase sequence and a bounded plain-text plan before checks", async () => {
  const fs = managed()
  delete fs.dirs[path + "/round-1"]
  const flow = fs.files[path + "/flow.json"]
  flow.phase = "building"
  fs.files[path + "/plan.md"] = "\u202eTest the boundary\u0000\n" + "x".repeat(600)
  const run = await load(fs, path)
  assert.deepEqual(stages(run), ["planning", "building", "checking", "reviewing", "proposing", "gate"])
  assert.equal(run.flow.phase, "building")
  assert.match(run.plan, /^Test the boundary\nx+…$/)
  assert.equal(run.plan.length, 561)
  assertRecoverable(run)
  flow.error = "Builder stopped"
  fs.files[path + "/plan.md"] = "z".repeat(1024 * 1024 + 1)
  fs.reads.length = 0
  const failed = await load(fs, path)
  assert.equal(fs.reads.includes(path + "/plan.md"), false)
  assert.equal(failed.plan, "")
  assert.deepEqual(stages(failed), stages(run))
  assert.deepEqual(commandArgs("advance", failed), ["-m", "factory", "advance", path])
})

test("repair progress follows the workflow round and stays off decision and history screens", async () => {
  const fs = managed()
  fs.files[path + "/plan.md"] = "Initial plan"
  assert.deepEqual(stages(await load(fs, path)), [])
  assert.equal(fs.reads.includes(path + "/plan.md"), false)
  Object.assign(fs.files[path + "/flow.json"], { phase: "repairing", round: 2 })
  const repairing = await load(fs, path)
  assert.equal(repairing.round, 1)
  assert.deepEqual(stages(repairing), ["repairing", "checking", "reviewing", "proposing", "gate"])
  assert.deepEqual(stages((await load(repair(), path)).previous), [])
  fs.files[path + "/aborted.json"] = { base }
  assert.deepEqual(stages(await load(fs, path)), [])
})

test("only a current proposal and matching request can drive the managed workflow", async () => {
  const fs = managed()
  const run = await load(fs, path)
  assert.deepEqual(run.sides.A.proposal.risks, ["Removed lines"])
  assert.equal(run.sides.B.proposal.findings, 2)
  assert.equal(canLand(run, "A"), true)
  assert.equal(commandArgs("advance", run, "A"), null)
  assert.deepEqual(commandArgs("changes", run, "B"),
    ["-m", "factory", "changes", path, "B", "--expect-round", "1", "--expect-sha", b])
  fs.files[folder + "request.json"] = { side: "B", sha: b, reason: "Fix; $invalid" }
  const requested = await load(fs, path)
  assert.equal(requested.request.side, "B")
  assert.equal(canLand(requested, "A"), false)
  assert.equal(commandArgs("changes", requested, "B"), null)
  assert.deepEqual(commandArgs("advance", requested), ["-m", "factory", "advance", path])
  fs.files[folder + "request.json"].sha = a
  assertClosed(await load(fs, path))
})

test("reject stale, malformed or conflicting lifecycle evidence", async () => {
  for (const edit of [
    (p, flow) => { flow.phase = "unknown" },
    (p, flow) => { flow.round = 2 },
    p => { p.base = a },
    p => { p.candidates.B.sha = a },
    p => { p.candidates.B.risks = [false] },
    p => { p.candidates.A.files = -1 },
    p => { p.candidates.B.findings = 0 },
    (p, flow, files) => { delete files[folder + "proposal.json"] },
    (p, flow, files) => { files[path + "/aborted.json"] = { base: b } },
  ]) {
    const fs = managed()
    edit(fs.files[folder + "proposal.json"], fs.files[path + "/flow.json"], fs.files)
    const run = await load(fs, path)
    assert.ok(run.warning)
    assertClosed(run)
  }
})

test("unfinished checkpoints offer locked recovery only, terminal states and history stay closed", async () => {
  const fs = managed()
  const flow = fs.files[path + "/flow.json"]
  for (const phase of ["planning", "building", "checking", "reviewing", "proposing", "repairing"]) {
    flow.phase = phase
    assertRecoverable(await load(fs, path))
  }
  flow.error = "Stopped"
  const stopped = await load(fs, path)
  assert.equal(canLand(stopped, "A"), false)
  assert.equal(commandArgs("changes", stopped, "B"), null)
  assert.deepEqual(commandArgs("abort", stopped), ["-m", "factory", "abort", path])
  assert.deepEqual(commandArgs("advance", stopped), ["-m", "factory", "advance", path])
  fs.files[path + "/aborted.json"] = { base }
  const aborted = await load(fs, path)
  assert.equal(aborted.aborted, true)
  assertClosed(aborted)
  const repaired = repair()
  const second = await load(repaired, path)
  assertClosed(second.previous)
  assert.equal(commandArgs("changes", second, "A"), null)
  repaired.files[path + "/landed.json"] = { base, side: "B", sha: a }
  assertClosed(await load(repaired, path))
})

// Exercise the actual window controller without a desktop process, a shell or a real PTY.
async function windowHost(fs, choose) {
  const session = { id: "test", directory: "/local/factory with spaces", serverId: "local" }
  const launches = [], copies = [], panels = []
  const services = {
    Diff: { FromPatch: patch => ({ patch, closed: false, Close() { this.closed = true } }) },
    Workspace: fs, Sessions: { Routed: () => session }, App: { Platform: "linux" },
    Server: { IsLocal: () => true, IsLive: () => true, CanWrite: () => true },
    System: { CopyText: text => copies.push(text) },
    Layout: { OpenPanel: (key, options) => panels.push([key, { ...options }]) },
    Dialog: {
      SelectAsync: spec => choose(spec, session),
      ConfirmAsync: spec => choose(spec, session) === "copy",
    },
    Terminal: { Available: () => true, Create(spec) { launches.push({ ...spec }); return { Id: "new" } } },
  }
  fs.dirs[".runs"] = 1
  fs.files["factory/__main__.py"] = "test"
  let panel, reading
  const context = {
    GetService: key => services[key], AddCommand() {}, AddPanel: spec => { panel = spec },
    CreateSignal: () => ({ Fire() {}, Version: () => 1 }),
  }
  const imports = {
    "@opencode/plugin": { defineWindow: setup => setup(context) },
    "./data": require("../gui/data.js"),
    "./view": { panel: (state, width, actions) => ({ state, actions }) },
  }
  const source = require("node:fs").readFileSync(require.resolve("../gui/init.js"), "utf8")
  require("node:vm").runInNewContext(source, {
    module: {}, require: name => imports[name], clearTimeout() {}, setTimeout() {},
    task: { spawn: callback => { reading = callback() } },
  })
  const props = { directory: session.directory, sessionId: session.id }
  panel.onFocus(props)
  await reading
  const render = () => panel.render({ Memo: (key, version, callback) => callback() }, props)
  return { render, launches, copies, panels, services, close: panel.onClose }
}

test("native diffs are reused, replaced on candidate change and released on close", async () => {
  const host = await windowHost(workspace(), () => null)
  const first = host.render().state.diff
  assert.equal(first.patch, "first")
  host.render().actions.change({ tab: "Checks" })
  assert.equal(host.render().state.diff, first)
  host.render().actions.change({ side: "B" })
  const next = host.render().state.diff
  assert.equal(next.patch, "second")
  assert.equal(first.closed, true)
  host.close()
  assert.equal(next.closed, true)
})

test("approval opens a fresh terminal in the routed checkout with pinned argv and no input", async () => {
  const host = await windowHost(workspace(), () => "open")
  await host.render().actions.decide("land")
  await host.render().actions.decide("land") // Repeated clicks wait for a refresh.
  assert.deepEqual(host.launches, [{
    command: "python", args: ["-m", "factory", "land", path, "A", "--expect-round", "1", "--expect-sha", a],
    directory: "/local/factory with spaces", cwd: "/local/factory with spaces", title: "Review approval",
  }])
  assert.deepEqual(host.panels, [["terminal:main", { sessionId: "test", instance: "new", pane: "bottom" }]])
  assert.deepEqual(host.copies, [])
  assert.match(host.render().state.notice, /Continue in Terminal/)
})

test("a changed target, risk summary or review blocks even an unchanged command", async () => {
  for (const change of [
    fs => { fs.files[path + "/run.json"].repo = "/elsewhere" },
    fs => { fs.files[folder + "proposal.json"].candidates.A.risks = ["Binary change"] },
    fs => { fs.reports[0].report.A.summary = "Revised review" },
  ]) {
    const fs = managed()
    const host = await windowHost(fs, () => { change(fs); return "open" })
    await host.render().actions.decide("land")
    assert.match(host.render().state.notice, /Run changed/)
    assert.deepEqual(host.launches, [])
    assert.deepEqual(host.copies, [])
  }
})

test("a fresh run needs explicit consent to launch models", async () => {
  const fs = workspace()
  delete fs.dirs[path + "/round-1"]
  let menu
  const host = await windowHost(fs, spec => { menu = spec; return "cancel" })
  assert.deepEqual(host.launches, [])
  await host.render().actions.decide("advance")
  assert.equal(menu.value, "copy")
  assert.deepEqual(Array.from(menu.options, option => option.value), ["open", "copy"])
  assert.match(menu.body, /charges/)
  assert.deepEqual(host.launches, [])
  assert.deepEqual(host.copies, [])
})

test("cancel, changed session and a new round never launch or copy stale commands", async () => {
  for (const choice of ["cancel", "switch", "repair", "copy"]) {
    const fs = workspace()
    const host = await windowHost(fs, (spec, session) => {
      if (choice === "switch") session.directory = "/unrelated"
      if (choice === "repair" || choice === "copy") fs.dirs[path + "/round-2"] = 10
      return choice === "switch" || choice === "repair" ? "open" : choice
    })
    await host.render().actions.decide("changes")
    assert.deepEqual(host.launches, [])
    assert.deepEqual(host.copies, [])
  }
})

test("a read-only host can offer an explicit safe copy without launching", async () => {
  let menu
  const host = await windowHost(workspace(), spec => { menu = spec; return "copy" })
  host.services.Server.CanWrite = () => false
  await host.render().actions.decide("abort")
  assert.equal(menu.confirmLabel, "Copy command")
  assert.equal(menu.options, undefined)
  assert.deepEqual(host.copies, ["python -m factory abort .runs/task"])
  assert.deepEqual(host.launches, [])
})
