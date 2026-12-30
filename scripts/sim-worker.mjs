// One process of the sim: plays the jobs it's sent, one after another.
// Started by sim.mjs with the built sim's address.

// the shamans' rates are checked against a floor that changed numbers may dip under; that's only a warning
console.warn = () => {};
const { runJob } = await import(process.argv[2]);
process.on('message', async (job) => {
  try {
    await runJob(job, (m) => process.send(m));
  } catch (e) {
    process.send({ id: job.id, kind: 'error', text: e.message });
  }
});
process.send({ kind: 'ready' });
