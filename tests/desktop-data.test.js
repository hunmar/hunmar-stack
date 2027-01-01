const test = require("node:test")
const assert = require("node:assert/strict")
const { discover, load, canLand } = require("../.opencode/plugins/hunmar-factory/data.js")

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
  assert.match(run.warning, /candidates/)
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
