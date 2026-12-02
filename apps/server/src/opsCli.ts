// The operator's commands, run inside the app's container. See deploy/ops.sh.
const USAGE = `Commands:
  inbox                               open reports, reported messages and reported players
  close <report number>               mark a report as dealt with
  remove <message number>             erase a chat message
  suspend <game ID> <reason words>    sign a player out and keep them out
  restore <game ID>                   let a suspended player back
  delete <game ID> --yes              erase an account for good, with the rooms it runs`;

async function main() {
  const [command, target, ...rest] = process.argv.slice(2);
  const token = process.env.OPS_TOKEN;
  if (!token) throw new Error('Set OPS_TOKEN for the app first.');
  const call = async (method: string, path: string, body?: unknown) => {
    const response = await fetch(`http://127.0.0.1:${process.env.PORT || 3001}/api/ops${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`Refused (${response.status}): ${text}`);
    return text ? JSON.parse(text) : null;
  };
  const id = encodeURIComponent(target ?? '');

  if (command === 'inbox') {
    console.log(JSON.stringify(await call('GET', '/inbox'), null, 2));
    return;
  }
  if (!target) throw new Error(USAGE);
  if (command === 'close') await call('POST', `/support/${id}/close`);
  else if (command === 'remove') await call('POST', `/messages/${id}/remove`);
  else if (command === 'suspend' && rest.length) {
    await call('POST', `/players/${id}/suspend`, { reason: rest.join(' ') });
  } else if (command === 'restore') await call('POST', `/players/${id}/restore`);
  else if (command === 'delete' && rest[0] === '--yes') await call('DELETE', `/players/${id}`);
  else throw new Error(USAGE);
  console.log('Done.');
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
