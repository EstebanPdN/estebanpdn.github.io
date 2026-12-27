// The desktop converter's Python, run in a worker by Pyodide.

/** The reason that Python gives, without its traceback. */
export function pythonReason(error) {
  const last = String(error?.message ?? error)
    .trimEnd()
    .split('\n')
    .at(-1);
  return last.replace(/^(?:[\w.]*(?:Error|Exception|Rejected\w*)): /, '');
}

/** Starts Python with an engine (a zip made by tools/converter-web/pack.py) in /engine. */
export async function startPython(engine, loadPyodide) {
  loadPyodide ??= (await import('./pyodide/pyodide.mjs')).loadPyodide;
  const py = await loadPyodide({ stdout: () => {}, stderr: (message) => console.warn(message) });
  py.FS.mkdirTree('/engine');
  py.unpackArchive(engine, 'zip', { extractDir: '/engine' });
  py.runPython("import sys; sys.path.insert(0, '/engine')");
  return py;
}

const PAGE = 1 << 16;

/** The parts of a program's fresh memory that are not zero. */
function snapshot(memory) {
  const bytes = new Uint8Array(memory.buffer);
  const words = new Uint32Array(memory.buffer);
  const kept = [];
  for (let at = 0; at < bytes.length; at += PAGE) {
    if (words.subarray(at / 4, (at + PAGE) / 4).some((word) => word)) {
      kept.push([at, bytes.slice(at, at + PAGE)]);
    }
  }
  return kept;
}

/**
 * Opens a WebAssembly program to be run many times. A browser has no room for a new
 * instance each time, so this one gets its first memory back before every run, as if
 * it had just started. mount(module) prepares its files.
 */
export async function openProgram(name, factory, module, mount) {
  let memory;
  let run = null;
  const text = (bytes) => new TextDecoder().decode(new Uint8Array(bytes));
  const program = await factory({
    thisProgram: name,
    instantiateWasm(imports, done) {
      const instance = new WebAssembly.Instance(module, imports);
      memory = instance.exports.memory ?? imports.env?.memory;
      memory ??= Object.values(instance.exports).find((e) => e instanceof WebAssembly.Memory);
      done(instance, module);
      return instance.exports;
    },
    preRun: [mount],
    stdin: () => (run && run.at < run.input.length ? run.input[run.at++] : null),
    stdout: (code) => code !== null && run?.out.push(code),
    stderr: (code) => code !== null && run?.err.push(code),
  });
  const first = snapshot(memory);
  const stack = program.stackSave();
  let used = false;
  return (argv, input, cwd) => {
    if (used) {
      new Uint8Array(memory.buffer, 0, program._sbrk(0)).fill(0);
      for (const [at, bytes] of first) new Uint8Array(memory.buffer).set(bytes, at);
      program.stackRestore(stack);
    }
    used = true;
    run = { input, at: 0, out: [], err: [] };
    if (cwd) program.FS.chdir(cwd);
    let code;
    try {
      code = program.callMain(argv);
      program._fflush(0);
    } catch (error) {
      console.warn(name, error);
      code = 134;
      run.err.push(...new TextEncoder().encode(`${name} stopped: ${error?.message ?? error}`));
    }
    return [code, text(run.out), text(run.err)];
  };
}

/**
 * Runs those programs for forge_process.py, on Python's own files.
 * folders: those that a program may see.
 */
export async function programBridge(py, programs, folders) {
  const opened = {};
  for (const [name, { factory, module }] of Object.entries(programs)) {
    opened[name] = await openProgram(name, factory, module, ({ FS, PROXYFS }) => {
      for (const folder of folders) {
        FS.mkdirTree(folder);
        FS.mount(PROXYFS, { root: folder, fs: py.FS }, folder);
      }
    });
  }
  return (name, argv, input, cwd) => {
    const inside = folders.some((folder) => cwd.startsWith(folder));
    const bytes = new Uint8Array(input?.toJs ? input.toJs() : (input ?? 0));
    return JSON.stringify(opened[name](JSON.parse(argv).slice(1), bytes, inside ? cwd : '/'));
  };
}
