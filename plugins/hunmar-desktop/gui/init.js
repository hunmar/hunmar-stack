const plugin = require("@opencode/plugin")
const { discover, load, commandArgs, sameEvidence } = require("./data")
const { panel } = require("./view")

const prompts = {
  land: ["Review approval", "Inspect the diff and recheck the commit in Terminal. Only enter its prefix if you approve."],
  changes: ["Request changes", "Enter feedback in Terminal. A separate advance starts the repair."],
  abort: ["Abort run", "Confirm in Terminal to close this run and block landing."],
  advance: ["Advance run", "Starts configured models and runs generated code. Model usage may incur charges."],
}

module.exports = plugin.defineWindow(ctx => {
  const layout = ctx.GetService("Layout")
  const workspace = ctx.GetService("Workspace")
  const system = ctx.GetService("System")
  const sessions = ctx.GetService("Sessions")
  const server = ctx.GetService("Server")
  const dialog = ctx.GetService("Dialog")
  const changed = ctx.CreateSignal()
  const state = {
    directory: "", paths: [], run: null, side: "A", tab: "Changes",
    busy: false, error: "", copied: "", picking: false, history: false,
    launching: false, notice: "", needsRefresh: false, diff: null,
  }
  const displayed = () => state.history && state.run?.previous ? state.run.previous : state.run
  const defaultSide = run => run?.landed || (run?.sides.B.passed && !run.sides.A.passed ? "B" : "A")

  let generation = 0
  let pendingPath = ""
  let timeout
  let patch = ""
  const update = fields => {
    Object.assign(state, fields)
    const next = displayed()?.sides[state.side].patch || ""
    if (next !== patch) {
      state.diff?.Close()
      patch = next
      state.diff = null
      if (next) {
        try {
          state.diff = ctx.GetService("Diff").FromPatch(next)
        } catch {
          // OpenFile remains available for unsupported or over-limit changes.
        }
      }
    }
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
    update({ busy: true, picking: false, copied: "", error: "", notice: "", needsRefresh: false })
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

  function localTerminal(props) {
    const session = sessions.Routed()
    if (!session || session.id !== props.sessionId || session.directory !== props.directory ||
        session.serverId !== "local" || !server.IsLocal() || !server.IsLive() || !server.CanWrite() ||
        ctx.GetService("App").Platform === "web") return null
    const terminal = ctx.GetService("Terminal")
    return terminal.Available() ? terminal : null
  }

  async function decide(action, props) {
    const run = displayed()
    const side = state.side
    const args = commandArgs(action, run, side)
    if (!args || state.busy || state.launching || state.needsRefresh || props.directory !== state.directory) return
    const ticket = generation
    const current = () => {
      const session = sessions.Routed()
      return ticket === generation && run === displayed() && side === state.side &&
        session?.id === props.sessionId && session.directory === props.directory
    }
    const command = "python " + args.join(" ")
    const [title, details] = prompts[action]
    update({ launching: true, copied: "", notice: "" })
    try {
      const cli = await workspace.StatAsync("factory/__main__.py")
      if (!current()) return
      const available = cli.exists && !cli.isDir && localTerminal(props)
      const body = details + "\n\nRun only in a trusted checkout.\n" + props.directory + "\n\n" + command
      let choice
      if (available) {
        choice = await dialog.SelectAsync({
          title, body, value: "copy",
          options: [
            { value: "open", label: "Open terminal", description: "Run this command in a fresh terminal" },
            { value: "copy", label: "Copy command", description: "Inspect and run it yourself" },
          ],
        })
      } else if (await dialog.ConfirmAsync({ title, body, confirmLabel: "Copy command" })) {
        choice = "copy"
      }
      if (!current() || (choice !== "open" && choice !== "copy")) return

      // A repair or another operator may have changed the run while the dialog was open.
      const fresh = await load(workspace, run.path)
      if (!current()) return
      if (!sameEvidence(run, fresh) || commandArgs(action, fresh, side)?.join(" ") !== args.join(" ")) {
        update({ notice: "Run changed. Refresh and review it again.", needsRefresh: true })
        return
      }
      if (choice === "copy") return copy(command)
      const terminal = available && localTerminal(props)
      if (!terminal) {
        update({ notice: "Active workspace changed. Reopen Factory." })
        return
      }
      // The CLI owns every prompt. Never type into this or an existing terminal.
      let pty
      try {
        pty = terminal.Create({ directory: props.directory, cwd: props.directory, title, command: "python", args })
      } catch (error) {
        const fallback = await dialog.ConfirmAsync({
          title: "Terminal unavailable", body: String(error) + "\n" + command, confirmLabel: "Copy command",
        })
        if (fallback && current()) copy(command)
        return
      }
      layout.OpenPanel("terminal:main", { sessionId: props.sessionId, instance: pty.Id, pane: "bottom" })
      update({ notice: "Continue in Terminal. Refresh when finished.", needsRefresh: true })
    } catch (error) {
      if (current()) update({ notice: String(error) })
    } finally {
      update({ launching: false })
    }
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
    onClose: () => {
      generation++
      clearTimeout(timeout)
      update({ directory: "", run: null })
    },
    render(view, props) {
      if (state.directory !== props.directory) {
        return require("@opencode/ui").text("Select Factory to load this workspace.")
      }
      return view.Memo("factory", [changed.Version(), props.width, props.sessionId, view.dark].join("/"), () =>
        panel({ ...state, run: displayed(), latest: state.run }, props.width, {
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
          decide: action => decide(action, props),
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
