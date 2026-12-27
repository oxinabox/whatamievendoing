// The values the start uses, from the environment first, then config.json.
export function settingsFrom({ env, config }) {
  const org = env.WHATAMIEVENDOING_ORG || config.org;
  return {
    org,
    // Without an orgName, the group titles use the organisation's login.
    orgName: config.orgName || org,
    linearTeam: config.linearTeam,
    hidden: config.hidden,
  };
}

// Which Linear team's active cycle the board reads. `teams` is the key's own teams, as Linear lists them.
// Returns { key } for the team to read, or { key: null, choose } when several teams are open and none is set.
export function chooseTeam({ linearTeam, teams }) {
  const keys = teams.map((team) => team.key);
  if (linearTeam) {
    if (!keys.includes(linearTeam)) {
      throw new Error(`linearTeam "${linearTeam}" is not one of your Linear teams: ${keys.join(', ') || 'none'}. Fix it in config.json.`);
    }
    return { key: linearTeam };
  }
  if (keys.length === 0) {
    throw new Error('Your Linear key is in no Linear team, so there is no cycle to show. Join a team in Linear, then start again.');
  }
  if (keys.length === 1) return { key: keys[0] };
  return { key: null, choose: keys };
}
