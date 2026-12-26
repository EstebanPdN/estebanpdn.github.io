"""Lets the desktop converter's Python run in a browser, which has no processes.

`python -c WORKER …` commands run at once in this interpreter; every other command
goes to `bridge`, which runs a WebAssembly build of the program the converter would
have started. Such a program is a small file here: MARK and its name, so copies of
it work too. install() replaces subprocess.Popen; subprocess.run is built on it.
"""
import contextlib
import io
import json
import os
import subprocess
import sys
import traceback

MARK = 'forge-wasm:'
bridge = None  # (name, argv as JSON, stdin bytes, cwd) -> JSON [code, stdout, stderr]


def _python(argv):
    """Runs `python [flags] -c CODE args…` here. Returns the exit code."""
    at = argv.index('-c')
    code, saved = argv[at + 1], (sys.argv, list(sys.path))
    sys.argv = ['-c', *argv[at + 2:]]
    try:
        exec(compile(code, '<worker>', 'exec'), {'__name__': '__main__'})
        return 0
    except SystemExit as stop:
        if stop.code is None or isinstance(stop.code, int):
            return stop.code or 0
        print(stop.code, file=sys.stderr)
        return 1
    except BaseException:
        traceback.print_exc()
        return 1
    finally:
        sys.argv, sys.path[:] = saved[0], saved[1]


class Popen:
    """A command that has already ended when the constructor returns."""

    def __init__(self, args, *, cwd=None, env=None, stdin=None, stdout=None, stderr=None, text=None,
                 universal_newlines=None, encoding=None, errors=None, creationflags=0, **_):
        self.args, self.pid = args, 1
        self.stdin = None
        self._text = bool(text or universal_newlines or encoding)
        argv = [str(a) for a in args]
        out, err = io.StringIO(), io.StringIO()
        saved_env, saved_cwd = dict(os.environ), os.getcwd()
        data = stdin.read() if hasattr(stdin, 'read') else b''
        try:
            if env is not None:
                os.environ.clear()
                os.environ.update(env)
            if cwd is not None:
                os.chdir(cwd)
            if '-c' in argv:
                with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                    self.returncode = _python(argv)
            else:
                with open(argv[0]) as file:
                    name = file.read(64)
                if not name.startswith(MARK):
                    raise FileNotFoundError(f'no web build of {argv[0]}')
                data = data.encode() if isinstance(data, str) else data
                self.returncode, o, e = json.loads(bridge(name[len(MARK):], json.dumps(argv), data, os.getcwd()))
                out.write(o)
                err.write(e)
        finally:
            os.environ.clear()
            os.environ.update(saved_env)
            os.chdir(saved_cwd)
        out, err = out.getvalue(), err.getvalue()
        if stderr == subprocess.STDOUT:
            out, err = out + err, ''
        self._out = self._give(stdout, out)
        self._err = self._give(stderr, err)
        self.stdout = self._stream(self._out)
        self.stderr = self._stream(self._err)

    def _give(self, target, text):
        if target == subprocess.PIPE:
            return text if self._text else text.encode()
        if hasattr(target, 'write'):
            try:
                target.write(text.encode())
            except TypeError:
                target.write(text)
        elif target is None and text:
            sys.stdout.write(text)
        return None

    def _stream(self, value):
        return None if value is None else (io.StringIO(value) if self._text else io.BytesIO(value))

    def poll(self):
        return self.returncode

    def wait(self, timeout=None):
        return self.returncode

    def communicate(self, input=None, timeout=None):
        return self._out, self._err

    def kill(self):
        pass

    terminate = kill

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return None


def install(run=None):
    global bridge
    subprocess.Popen, bridge = Popen, run
