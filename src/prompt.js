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
  // Starts muted: a key pasted before the first question (while the GitHub check runs) is not shown.
  let muted = true;
  const sink = new Writable({
    write(chunk, _encoding, done) {
      if (!muted) output.write(chunk);
      done();
    },
  });
  // historySize 0: a key typed here is not kept for the Up arrow to bring back. prompt '': no readline "> " on redraws.
  const rl = createInterface({ input, output: sink, terminal: Boolean(input.isTTY), historySize: 0, prompt: '' });
  let pending = null;
  let closed = false;

  const cancel = () => {
    closed = true;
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
        // Clears what was typed ahead, so the next question does not redraw it on screen.
        if (input.isTTY) rl.write(null, { ctrl: true, name: 'u' });
        output.write(question);
        muted = secret;
        pending = reject;
        // A secret answer stays muted until the next question, so nothing typed later shows it.
        rl.question('', (answer) => {
          pending = null;
          if (secret) output.write('\n');
          resolve(answer);
        });
      });
    },
    // True after Ctrl+C or the end of input, even when no question was waiting (a key check can be cancelled).
    isCancelled: () => closed,
    cancel,
    close() {
      rl.close();
    },
  };
}
