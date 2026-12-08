'use strict';
// The mail-actions worker only ever performs actions Ahmed queued with an explicit tap.
const fs = require('node:fs'), assert = require('node:assert/strict');
const worker = fs.readFileSync(__dirname + '/../scripts/outlook-actions-cloud.js', 'utf8');
const wf = fs.readFileSync(__dirname + '/../.github/workflows/outlook-actions.yml', 'utf8');
const app = fs.readFileSync(__dirname + '/../outlook-mail.js', 'utf8');
assert(/ALLOWED=\['openBody','markRead','markAllRead','archive'\]/.test(worker), 'the worker allow-lists exactly the four tapped actions');
assert(/!ALLOWED\.includes/.test(worker) && /Unknown action type\. Refused\./.test(worker), 'anything else in the queue is refused');
assert(/workflow_dispatch/.test(wf) && /outlook-actions-cloud\.js/.test(wf), 'the workflow runs the actions worker');
assert(/group: opera-cloud/.test(wf), 'shares the cloud sign-in group with the reader');
assert(/status:'queued'/.test(app) && /outlookMail\/actions/.test(app), 'the app queues actions, it never touches the mailbox itself');
assert(/workflows\/outlook-actions\.yml\/dispatches/.test(app), 'the app dispatches the actions workflow');
assert(/openTapped\(k\)/.test(app), 'mark-read-on-open happens only from his tap on a mail row');
assert(/markAllArmed/.test(app) && /Tap again to mark/.test(app), 'mark-all-read needs the two-tap confirm');
assert(!/console\.log\([^)]*text/.test(worker), 'mail body text is never logged');
console.log('outlook-actions-cloud: only tapped actions, queued by the app, executed by the worker');
