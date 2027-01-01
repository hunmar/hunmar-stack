const plugin = require("@opencode/plugin")
const { discover, load, landingCommand } = require("./data")
const { panel } = require("./view")

module.exports = plugin.defineWindow(ctx => {
  const layout = ctx.GetService("Layout")
  const workspace = ctx.GetService("Workspace")
  const system = ctx.GetService("System")
  const changed = ctx.CreateSignal()
  const state = {
    directory: "", paths: [], run: null, side: "A", tab: "Changes",
    busy: false, error: "", copied: "", picking: false, history: false,
  }
  const displayed = () => state.history && state.run?.previous ? state.run.previous : state.run
  const defaultSide = run => run?.landed || (run?.sides.B.passed && !run.sides.A.passed ? "B" : "A")

  let generation = 0
  let pendingPath = ""
  let timeout
  const update = fields => {
    Object.assign(state, fields)
    changed.Fire()
  }

  // Ignore late reads when a user switches sessions, runs or workspaces.
  function refresh(directory, preferred) {
    clearTimeout(timeout)
    const ticket = ++generation
    if (directory !== state.directory) {
      update({ directory, paths: [], run: null, side: "A", tab: "Changes" })
    }
    const previous = state.run
    pendingPath = preferred || (state.busy && state.directory === directory && previous ? pendingPath : previous?.path)
    const path = pendingPath
    timeout = setTimeout(() => {
      if (ticket !== generation) return
      generation++
      update({ busy: false, run: null, paths: [], error: "Reading runs timed out. Refresh to retry." })
    }, 20000)
    update({ busy: true, picking: false, copied: "", error: "" })
    task.spawn(async () => {
      try {
        const root = await workspace.StatAsync(".runs")
        const paths = root.exists ? await discover(workspace) : []
        if (path && !paths.includes(path) && preferred) throw Error("Run no longer available. Refresh the list.")
        const current = paths.includes(path) ? path : paths[0]
        const run = current ? await load(workspace, current) : null
        if (ticket !== generation) return
        if (previous?.path !== run?.path || previous?.round !== run?.round) {
          state.history = false
          state.side = defaultSide(run)
          state.tab = "Changes"
        }
        update({ run, paths, busy: false })
      } catch (error) {
        if (ticket === generation) update({ busy: false, run: null, paths: [], error: String(error) })
      } finally {
        if (ticket === generation) clearTimeout(timeout)
      }
    })
  }

  function copy(command) {
    system.CopyText(command)
    update({ copied: command })
    setTimeout(() => {
      if (state.copied === command) update({ copied: "" })
    }, 2200)
  }

  ctx.AddCommand({
    id: "open", title: "Open Factory", group: "View", section: "session",
    slash: { name: "factory" }, requiresSession: true, editable: true,
    bind: "ctrl+alt+shift+j", run: () => layout.OpenPanel("main"),
  })
  const workbench = () => system.OpenExternal("http://127.0.0.1:3000")
  ctx.AddCommand({
    id: "workbench", title: "Open local workbench", group: "View", section: "session",
    slash: { name: "workbench" }, requiresSession: true, run: workbench,
  })
  ctx.AddPanel({
    id: "main", title: "Factory", icon: "factory", width: 490,
    description: "Compare candidates and review evidence",
    onFocus: props => refresh(props.directory),
    onClose: () => { generation++; clearTimeout(timeout); state.directory = "" },
    render(view, props) {
      if (state.directory !== props.directory) {
        return require("@opencode/ui").text("Select Factory to load this workspace.")
      }
      return view.Memo("factory", [changed.Version(), props.width, props.sessionId, view.dark].join("/"), () =>
        panel({ ...state, run: displayed(), latest: state.run }, props.width, {
          workbench,
          change: fields => update({ copied: "", ...fields }),
          refresh: path => refresh(props.directory, path),
          round: number => {
            const latest = state.run
            if (state.busy || !latest?.previous || displayed().round === number) return
            const history = number === 1
            // A and B are shuffled on each check. Never follow a letter across rounds.
            const side = history ? (latest.previous.sides.B.passed === false ? "B" : "A") : defaultSide(latest)
            update({ history, side, copied: "" })
          },
          demo: () => copy("python -m factory demo .runs/queue-demo"),
          land: () => {
            const command = landingCommand(displayed(), state.side)
            if (command && !state.busy) copy(command)
          },
          open: ext => {
            const run = displayed()
            if (!run?.round || state.busy) return
            const file = ext === "reviews" ? "reviews.json" : state.side + "." + ext
            workspace.OpenFile(props.sessionId, run.path + "/round-" + run.round + "/" + file)
          },
        }))
    },
  })
})
