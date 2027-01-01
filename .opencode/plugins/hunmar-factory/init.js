const plugin = require("@opencode/plugin")
const { discover, load, canLand } = require("./data")
const { panel } = require("./view")

module.exports = plugin.defineWindow(ctx => {
  const layout = ctx.GetService("Layout")
  const workspace = ctx.GetService("Workspace")
  const system = ctx.GetService("System")
  const changed = ctx.CreateSignal()
  const state = {
    directory: "", paths: [], run: null, side: "A", tab: "Changes",
    busy: false, error: "", copied: "", picking: false,
  }
  let generation = 0
  const update = fields => {
    Object.assign(state, fields)
    changed.Fire()
  }

  // Ignore late reads when a user switches sessions, runs or workspaces.
  function refresh(directory, preferred) {
    const ticket = ++generation
    if (directory !== state.directory) {
      update({ directory, paths: [], run: null, side: "A", tab: "Changes" })
    }
    const previous = state.run
    update({ busy: true, picking: false, copied: "", error: "" })
    task.spawn(async () => {
      try {
        const root = await workspace.StatAsync(".runs")
        const paths = root.exists ? await discover(workspace) : []
        const path = preferred || previous?.path
        const current = paths.includes(path) ? path : paths[0]
        const run = current ? await load(workspace, current) : null
        if (ticket !== generation) return
        if (previous?.path !== run?.path || previous?.round !== run?.round) {
          state.side = run?.landed || (run?.sides.B.passed && !run.sides.A.passed ? "B" : "A")
          state.tab = "Changes"
        }
        update({ run, paths, busy: false })
      } catch (error) {
        if (ticket === generation) update({ busy: false, run: null, paths: [], error: String(error) })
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
  ctx.AddPanel({
    id: "main", title: "Factory", icon: "factory", width: 490,
    description: "Compare candidates and review evidence",
    onFocus: props => refresh(props.directory),
    onClose: () => { generation++; state.directory = "" },
    render(view, props) {
      if (state.directory !== props.directory) {
        return require("@opencode/ui").text("Select Factory to load this workspace.")
      }
      return view.Memo("factory", [changed.Version(), props.width, props.sessionId, view.dark].join("/"), () =>
        panel(state, props.width, {
          change: fields => update({ copied: "", ...fields }),
          refresh: path => refresh(props.directory, path),
          demo: () => copy("python -m factory demo .runs/queue-demo"),
          land: () => {
            if (!state.busy && canLand(state.run, state.side)) {
              copy("python -m factory land " + state.run.path + " " + state.side)
            }
          },
          open: ext => {
            const run = state.run
            const file = ext === "reviews" ? "reviews.json" : state.side + "." + ext
            workspace.OpenFile(props.sessionId, run.path + "/round-" + run.round + "/" + file)
          },
        }))
    },
  })
})
