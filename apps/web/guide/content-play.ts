import { CELL_AREA_KM2, CELL_SPACING_KM } from '../../../packages/shared/src/atlas';
import { SUPPLY } from '../../../packages/shared/src/lifeline';
import { PLACE_KINDS } from '../../../packages/shared/src/places';
import { TITLES, XP, xpForLevel } from '../../../packages/shared/src/progression';
// Chapters about the screen, the map and the game. Numbers come from the game's own code.
import { LIMITS } from '../../../packages/shared/src/rules';
import { DEPOT_REFUSAL_TEXT, DEFAULT_RULES as R, REFUSAL_TEXT } from '../../../packages/shared/src/rules';
import { type LandTerrain, TERRAIN } from '../../../packages/shared/src/terrain';
import { WONDERS } from '../../../packages/shared/src/wonders';
import { type Chapter, esc, example, kbd, note, p, steps, swatch, table, ul } from './html';

const km = (cells: number) => Math.round(cells * CELL_SPACING_KM);
const minutes = (ms: number) => Math.round(ms / 60_000);

export const PLAY: Chapter[] = [
  {
    id: 'start',
    title: 'Getting started',
    summary: 'What holdyour.space is, and your first ten minutes.',
    topics: [
      {
        id: 'what',
        title: 'What holdyour.space is',
        also: 'about purpose idea introduction overview',
        body:
          p(
            'holdyour.space is a focus and teamwork app with a game on a real map of the Earth. You do real work in timed focus sessions. Finished work earns <b>supplies</b>, and supplies let you claim hexagons of land, alone or with your group.',
            'It is made for study halls, coding sprints, teams, classrooms, writing circles, hackathons, groups of friends, and people working alone. You can use only the focus tools, only the game, or both.',
          ) +
          ul([
            '<b>Productivity:</b> focus timer, tasks and estimates, daily plan, daily and weekly goals, streaks, calendar, insights, accountability buddies, group sprints and reports.',
            '<b>Accountability:</b> presence checks, evidence, teammate reviews, trust scores and clear limits on what can be proven.',
            '<b>Game:</b> territory on a real Earth with supply lines, sea routes, walls, banners, seasons and wonders.',
            '<b>People:</b> public and private rooms, chat lounges, room and banner chat, direct messages, profiles and custom figures.',
          ]),
      },
      {
        id: 'first-ten',
        title: 'Your first ten minutes',
        also: 'quick start tutorial beginner how to begin',
        body:
          steps([
            'Choose a name and colour, then press <b>Create my explorer</b>.',
            'Save your <b>recovery key</b>. It is shown once and is the only way back into your account.',
            'Pick a figure, say what you will use holdyour.space for, and set a daily focus goal.',
            'Choose where to begin: press <b>Find me a place</b> for three suggestions, use <b>Find me</b> to start near where you are, or zoom in anywhere and tap twice.',
            'Open <b>Focus</b>, type one clear goal and start a 25 minute timer. Answer any presence check.',
            'When time is up, say how it went. Your supplies arrive and you can claim more land.',
          ]) + note('Pip the owl gives a guided tour on your first visit. Replay it from <b>Help</b>.'),
      },
      {
        id: 'screen',
        title: 'The screen, button by button',
        also: 'interface layout menu dock buttons where is',
        body: table(
          ['Where', 'What', 'What it does'],
          [
            [
              'Top left',
              'Name and crest',
              'The room you are in, time left in the season, and who is online.',
            ],
            [
              'Bottom left',
              'Chat',
              'Every conversation: room and banner channels, lounges and direct messages. The red number counts unread.',
            ],
            ['Top right', 'Search', 'Find any place. Press <code>/</code> to jump to it.'],
            [
              'Top middle',
              'Pennants',
              'The five leading sides this season, on wide and tall screens. Click one for the standings.',
            ],
            [
              'Right',
              'Find players, Standings',
              'Search people by name or game ID, and see the full ranking.',
            ],
            ['Right', 'Globe / Flat map and view name', 'Change projection and what the map shows.'],
            ['Bottom right', '+ and −', 'Zoom in and out.'],
            ['Bottom right', 'Globe', 'Zoom out to the whole world.'],
            ['Bottom right', 'Crosshair (Find me)', 'Find your location and, if you wish, start there.'],
            ['Bottom right', 'Castle', 'Fly to your capital.'],
            ['Bottom right', 'Flag', 'Signal a place so people nearby and your banner can see it.'],
            ['Bottom left', 'Map credits', 'Where the map data comes from, with links to privacy and terms.'],
            [
              'Bottom',
              'Energy bar',
              'Energy, banked supplies, your level, and your cells, points and wonders.',
            ],
            [
              'Bottom',
              'Focus, Places, Rooms, Supply, People, Messages, Me, Help',
              'The main panels. Press a panel’s button again to close it.',
            ],
          ],
        ),
      },
      {
        id: 'controls',
        title: 'Moving around and keyboard shortcuts',
        also: 'keyboard shortcuts mouse touch pinch zoom pan controls',
        body:
          ul([
            'Drag to move. Scroll, pinch or use + and − to zoom.',
            'Tap a hexagon to see its card. Tap it again, or use the card’s button, to act on it.',
            'Right-click a place to signal it.',
          ]) +
          table(
            ['Key', 'Action'],
            [
              ['Arrow keys', 'Move the map'],
              [`${kbd('+')} / ${kbd('−')}`, 'Zoom'],
              [kbd('Enter'), 'Select the hexagon in the middle, and act on it if pressed again'],
              [kbd('H'), 'Go to your capital'],
              [kbd('F'), 'Signal the selected place'],
              [
                `${kbd('Enter')} in chat`,
                `Send. ${kbd('Shift')}+${kbd('Enter')} makes a new line, ${kbd('Esc')} cancels a reply or edit`,
              ],
              [kbd('/'), 'In this guide, jump to the search box'],
            ],
          ),
      },
    ],
  },
  {
    id: 'account',
    title: 'Your account',
    summary: 'Names, age, game ID, recovery key and signing in.',
    topics: [
      {
        id: 'create',
        title: 'Creating an explorer',
        also: 'sign up register name rules bot check captcha',
        body:
          p(
            'No email or password is needed. Choose a unique name and a banner colour, and tick the box to confirm you are 18 or older and accept the <a href="/terms">terms</a> and <a href="/privacy">privacy notice</a>.',
          ) +
          ul([
            'Names are 3 to 18 characters, start with a letter and use only English letters, numbers and single underscores. Look-alike names count as taken.',
            'When you press create, your browser does a short calculation (a proof of work) that makes mass bot sign-ups expensive. Where the site uses Cloudflare Turnstile, it also checks you are not a bot, usually without any puzzle.',
          ]),
      },
      {
        id: 'recovery',
        title: 'Game ID and recovery key',
        also: 'password forgot lost key sign in other device login',
        body: p(
          'Your <b>game ID</b> (like <code>HX-7K2M-9QXD</code>) is public; friends use it to find you. Your <b>recovery key</b> is secret. Together they sign you in on another device or after clearing the browser.',
          'The key is shown once. holdyour.space stores only a one-way hash of it, so nobody, including whoever runs the site, can tell you what it was. A lost key cannot be recovered.',
          'In <b>Help</b> you can make a new key. That signs out every other device.',
        ),
      },
    ],
  },
  {
    id: 'map',
    title: 'The map',
    summary: 'A real Earth in hexagons: terrain, places, views and search.',
    topics: [
      {
        id: 'grid',
        title: 'Hexagons and zoom levels',
        also: 'size resolution how big h3 grid dense detail tiles',
        body:
          p(
            `The game is played on about 1.4 billion land hexagons, each about ${Math.round(CELL_SPACING_KM * 1000)} m across (around ${CELL_AREA_KM2} km²), roughly a neighbourhood. The grid is Uber’s open H3 system, which covers the whole globe with nearly equal hexagons.`,
          ) +
          table(
            ['Zoomed', 'You see'],
            [
              ['Far (whole Earth)', 'A painted relief globe with the largest cities'],
              ['Countries', 'Large hexagons summarising the land under them'],
              ['Regions', 'Finer hexagons, then every kind of named place as you get closer'],
              ['Close', 'Every game hexagon, with symbols for its terrain'],
              ['Play', 'Territory, walls, castles, frontier dots and other players’ pointers'],
            ],
          ) +
          p(
            'The browser downloads only the small blocks of ground it is showing, and draws them on background threads so the page stays responsive.',
          ),
      },
      {
        id: 'sources',
        title: 'Where the map comes from',
        also: 'data accuracy satellite elevation climate copernicus geonames natural earth credits',
        body:
          table(
            ['What', 'Source', 'How fine it really is'],
            [
              [
                'Land cover (forest kinds, farms, towns, wetland, bare ground, snow, water, coasts)',
                'Copernicus Global Land Cover 100 m, 2019',
                '100 m',
              ],
              ['Heights', 'Mapzen terrain tiles on AWS Open Data', 'About 1.2 km'],
              [
                'Ruggedness and climate',
                'Computed from heights; Beck et al. 2018 Köppen-Geiger',
                'About 2.4 km and 1 km',
              ],
              ['Major rivers, big urban areas, glaciers', 'Natural Earth', '1:10 million'],
              ['Named places', 'GeoNames', 'Points'],
            ],
          ) +
          note(
            'Terrain describes 2019 land cover. New buildings, felled forests and shifting rivers since then will not show, and small features under about 100 m cannot. The map has no country borders or country names.',
          ),
      },
      {
        id: 'terrain',
        title: 'Every kind of terrain',
        also: 'ground forest mountain farm city desert wetland ice cost points defence friction supply',
        body:
          p(
            '<b>Cost</b> is the energy to claim it wild. <b>Points</b> count toward standings. <b>Defence</b> raises the price for a rival to capture it. <b>Supply effort</b> is how quickly supply is used up crossing it; lower is easier.',
          ) +
          table(
            ['Terrain', 'Cost', 'Points', 'Defence', 'Supply effort'],
            (Object.keys(TERRAIN) as LandTerrain[]).map((id) => {
              const t = TERRAIN[id];
              return [`${swatch(t.color)}${esc(t.label)}`, t.cost, t.points, t.defense, t.friction];
            }),
          ) +
          p(
            '<b>Town</b> is built-up land outside the largest urban areas; <b>City</b> is inside them. <b>Fresh water</b> beside or in a hexagon lets supply flow at half effort along it. A <b>shore</b> touches sea, lake or wide river and can be sailed from.',
          ),
      },
      {
        id: 'places',
        title: 'Named places and search',
        also: 'cities towns villages mountains lakes landmarks airport search find a place country state typo spelling nearby suggestions coordinates',
        body:
          p(
            'Millions of named places appear as you zoom in. Towns are white, natural features green, water blue and italic, landmarks gold. Tap a hexagon with a place on it to see its name and kind.',
          ) +
          table(
            ['Kinds of place shown'],
            PLACE_KINDS.map((k) => [esc(k.name)]),
          ) +
          p(
            'The <b>search box</b> at the top right of the map works with or without an account (press <code>/</code> to jump to it). The <b>Places</b> panel has the same search. Type two letters or more.',
          ) +
          ul([
            'It finds cities, towns, villages with a known population, countries, states, mountains, lakes, islands, parks, airports and famous landmarks.',
            'Accents and spacing are ignored: “zurich” finds “Zürich”. Well-known older or other names work too: “Bombay” finds Mumbai, “Eiffel Tower” finds Tour Eiffel.',
            'One word of a longer name is enough: “everest” finds Mount Everest. Famous places come before small ones with the same name.',
            'A spelling mistake in a well-known name is offered under <b>Similar names</b>.',
            'To choose between places with one name, add a country or a nearby city after a comma: “London, Canada”.',
            'Coordinates such as <code>30.9, 75.85</code> take you straight there.',
            'Arrow keys move through results and Enter opens one. After you pick a place, others nearby are suggested.',
          ]) +
          p(
            'The search runs in your browser over small files, so nothing you type is sent to the game server. The file host only sees which first letters were fetched.',
          ),
      },
      {
        id: 'views',
        title: 'Map views and heatmaps',
        also: 'heat map territory settlement battle focus elevation globe flat atlas',
        body:
          table(
            ['View', 'Shows'],
            [
              ['Atlas', 'Terrain, rivers and places. The normal view.'],
              [
                'Territory heat',
                'Which player holds each area, in their colour, brighter where they hold more of it.',
              ],
              ['Settlement heat', 'How much of each area has been claimed, by anyone.'],
              [
                'Battle heat',
                'Where land has been captured lately. It fades with a half-life of 30 minutes.',
              ],
              [
                'Focus heat',
                'Where players focused this week, shown only over very large areas so no person can be located.',
              ],
              ['Elevation', 'Height above sea level.'],
            ],
          ) +
          p(
            'Each view works as a globe or a flat map. All heatmaps are made from what happens in the game, never from where real people live.',
          ),
      },
      {
        id: 'locate',
        title: 'Find me: starting where you are',
        also: 'location gps privacy near me geolocation',
        body:
          p('Press the crosshair. Your browser asks permission first. Two choices:') +
          ul([
            '<b>Near me, not on me</b> (default): a random spot about 5 to 12 km away.',
            '<b>My exact hexagon</b>: the hexagon you are in. Others can then see where you are to within a few hundred metres.',
          ]) +
          p(
            'You see the starting land before confirming. Your GPS reading stays in your browser and is never sent. The server only learns the hexagon you choose to claim. If you already have a capital you can move it, giving up your old land, once every 24 hours.',
          ) +
          note(
            'Location needs a secure (https) address. If you deny permission, search for your town in Places instead.',
          ),
      },
    ],
  },
  {
    id: 'game',
    title: 'Playing the game',
    summary: 'Starting, moving, energy, supply lines, seasons and teams.',
    topics: [
      {
        id: 'founding',
        title: 'Your capital and Landfall suggestions',
        also: 'start begin found capital landfall suggestion shield newcomer',
        body: p(
          `A capital starts with all wild land within ${R.startRadius} hexagons of it (about ${1 + 3 * R.startRadius * (R.startRadius + 1)} hexagons). It must be on wild land at least ${R.capitalSpacing} hexagons (${km(R.capitalSpacing)} km) from other capitals, and it can never be captured.`,
          '<b>Find me a place</b> runs the Landfall matcher. It ranks every region of the map cheaply, looks closely at a shortlist plus a few random regions, scores spots by how much good land they could keep supplied, how crowded they are and how close your friends are, then offers three that are far apart.',
          `Newcomers are shielded near their capital for ${minutes(R.shieldMs)} minutes, until they attack someone.`,
        ),
      },
      {
        id: 'moves',
        title: 'Moves: claim, sweep, sail, capture, fortify',
        also: 'attack defend walls voyage ship expand take land cost',
        body:
          table(
            ['Move', 'How', 'Cost'],
            [
              [
                'Claim',
                'A wild hexagon touching your land or an ally’s',
                'The terrain’s cost, more for a wonder',
              ],
              ['Sweep', 'A wild hexagon and all its wild neighbours at once', 'The sum of their costs'],
              [
                'Sail',
                `A shore across water: up to ${km(R.voyageRange)} km from your coast, ${km(R.harbourRange)} km from a harbour (a depot on a shore)`,
                `Terrain cost + ${R.voyageSurcharge} + 1 per ${R.voyageCellsPerEnergy} hexagons sailed`,
              ],
              [
                'Capture',
                'A rival’s hexagon within reach',
                'Terrain cost + 1 + defence + 2 per wall + 1 or 2 for their supply + half their neighbouring supporters. A cut-off hexagon costs only 1',
              ],
              ['Fortify', `Your own hexagon, up to wall level ${R.maxWall}`, `${R.fortifyCost} per level`],
            ],
          ) +
          p('If a move is refused, the card says why:') +
          ul(Object.values(REFUSAL_TEXT).map(esc)) +
          p(
            'Moves are paused while your focus timer runs. The server checks every move, so two people can never take the same hexagon.',
          ),
      },
      {
        id: 'energy',
        title: 'Energy and supplies',
        also: 'refill regeneration points currency',
        body: p(
          `In the public world you hold up to ${R.baseEnergy} energy and gain one every ${R.regenMs / 1000} seconds. Focus earns <b>supplies</b>, at ${R.suppliesPerFocusMinute} per verified minute in the public world, banked up to ${R.maxSupplies}. Supplies are used when energy runs out.`,
          `Each wonder you hold and keep supplied (up to ${R.wonderBonusLimit}) adds ${R.wonderEnergyBonus} maximum energy and refills 10% faster. Rooms set their own numbers, and study rooms often turn refill off, so only focus moves you.`,
        ),
      },
      {
        id: 'lifeline',
        title: 'Lifeline: supply lines and weak points',
        also: 'supply network cut off wither depot chokepoint algorithm dijkstra tarjan sea lane harbour',
        body:
          p(
            'Every hexagon must be supplied from a capital of your side. Supply flows outward and is used up by each step, more in hard terrain, half as much along fresh water, and across the sea along lanes between ports.',
          ) +
          table(
            ['Level', 'Meaning'],
            [
              ['Strong', `At least ${SUPPLY.strongShare * 100}% of full supply left. Hardest to capture.`],
              ['Steady', `At least ${SUPPLY.steadyShare * 100}% left.`],
              ['Thin', 'Some left.'],
              [
                'Cut off',
                `Nothing reaches it. A rival takes it for 1 energy, and after ${Math.round(R.witherMs / 3_600_000)} hours it returns to the wild.`,
              ],
            ],
          ) +
          p(
            `A <b>depot</b> (${R.depotCost} energy) that supply can reach tops it back up, so a chain of depots can cross a long distance. You can run one depot plus one per ${R.cellsPerDepot} hexagons, at most ${R.maxDepots}, at least ${R.depotSpacing} hexagons apart. A depot on a shore is a harbour with long sea lanes.`,
          ) +
          ul(Object.values(DEPOT_REFUSAL_TEXT).map(esc)) +
          p(
            `Open <b>Supply</b> to see your levels and <b>weak points</b>: single hexagons whose loss would cut at least ${SUPPLY.chokepointMinStranded} others off. Fortify them, or build a second route.`,
          ) +
          example(
            'a mountain pass',
            p(
              'Your land spans two valleys joined by one pass. Lifeline marks the pass as a weak point. If a rival captures it, the far valley is cut off and cheap to take, unless a depot, sea lane or second route reaches it.',
            ),
          ) +
          note(
            'How it works inside: a “most supply first” search over your hexagons using a bucket queue, so it takes time in proportion to your territory, plus one pass of Tarjan’s articulation-point method for weak points. Both are checked against brute force on thousands of random networks.',
          ),
      },
      {
        id: 'seasons',
        title: 'Seasons, standings and experience',
        also: 'leaderboard ranking score level title xp experience reset hall of fame',
        body:
          p(
            'The public world runs in seasons. Standings count the points of each side’s land. When a season ends, winners join the hall of fame and the map becomes wild again. Your account, level, friends and focus history stay.',
          ) +
          table(
            ['Action (public world)', 'Experience'],
            [
              ['Found a capital', XP.found],
              ['Claim', XP.claim],
              ['Sail', XP.voyage],
              ['Capture', XP.capture],
              ['Fortify', XP.fortify],
              ['Build a depot', XP.depot],
              ['Take a wonder (extra)', XP.wonder],
              ['Find a secret', XP.discovery],
              ['Season place 1st, 2nd, 3rd', XP.seasonPlace.join(', ')],
              ['Each verified focus minute', 'up to 4'],
            ],
          ) +
          table(
            ['Level', 'Title', 'Experience needed'],
            TITLES.map(([level, title]) => [level, title, xpForLevel(level).toLocaleString('en')]),
          ),
      },
      {
        id: 'banners',
        title: 'Banners (teams)',
        also: 'team alliance clan group code',
        body: p(
          `A banner is a team inside a room, up to ${LIMITS.maxBannerSize} people. Create one in <b>People → Banner</b> and share its code or link. Members cannot capture each other, can expand from each other’s borders, share supply, rank together and get a private banner chat. You can change banners once every ${minutes(LIMITS.bannerSwitchMs)} minutes.`,
        ),
      },
      {
        id: 'wonders',
        title: 'Wonders and secrets',
        also: 'landmarks easter eggs discoveries hidden',
        body:
          p(
            `${WONDERS.length} real natural wonders are worth ${R.wonderPoints} points, cost more to claim and boost your energy. Secrets are also hidden on land, at sea and somewhere personal to you; explore, then see what you have found in Help.`,
          ) +
          table(
            ['Wonder', 'About'],
            WONDERS.map((w) => [esc(w.name), esc(w.lore)]),
          ),
      },
    ],
  },
];
