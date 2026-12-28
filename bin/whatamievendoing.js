#!/usr/bin/env node
// This file uses only old syntax on purpose: on a Node older than 22 it must print one sentence, not a syntax error.
// The rest of the program is loaded only after the check.
import console from 'node:console';
import process from 'node:process';

var major = Number(process.versions.node.split('.')[0]);
if (major < 22) {
  console.error('whatamievendoing needs Node 22 or newer. This is Node ' + process.versions.node + '. Install a newer Node, then try again.');
  process.exitCode = 1;
} else {
  import('../src/cli.js').then(
    (cli) => cli.main(process.argv.slice(2)).then((code) => {
      process.exitCode = code;
    }),
    (err) => {
      console.error(err && err.message ? err.message : 'whatamievendoing could not start.');
      process.exitCode = 1;
    },
  );
}
