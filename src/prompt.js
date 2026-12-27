import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';

// Ctrl+C or the end of input part way through the setup. Nothing is saved.
export class SetupCancelled extends Error {
  constructor() {
    super('Setup was cancelled. Nothing was saved.');
    this.name = 'SetupCancelled';
  }
}

// One question at a time on `input`, with `output` for the questions. A secret answer is not echoed: the echo goes
// to a sink that is muted while it is typed. Ctrl+C (SIGINT) or the end of input cancels the question in progress.
export function makePrompt({ input, output }) {
  let muted = false;
  const sink = new Writable({
    write(chunk, _encoding, done) {
      if (!muted) output.write(chunk);
      done();
    },
  });
  const rl = createInterface({ input, output: sink, terminal: Boolean(input.isTTY) });
  let pending = null;
  let closed = false;

  const cancel = () => {
    closed = true;
    muted = false;
    if (pending) {
      const reject = pending;
      pending = null;
      reject(new SetupCancelled());
    }
  };
  rl.on('SIGINT', () => {
    cancel();
    rl.close();
  });
  rl.on('close', cancel);

  return {
    ask(question, { secret = false } = {}) {
      return new Promise((resolve, reject) => {
        if (closed) {
          reject(new SetupCancelled());
          return;
        }
        output.write(question);
        muted = secret;
        pending = reject;
        rl.question('', (answer) => {
          muted = false;
          pending = null;
          if (secret) output.write('\n');
          resolve(answer);
        });
      });
    },
    cancel,
    close() {
      rl.close();
    },
  };
}
