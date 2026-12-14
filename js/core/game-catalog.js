/**
 * Centralized Game Metadata & How-to-Play Catalog (13 Games: 7 Playable + 6 Coming Soon)
 * SDD-11 §1 (REQ-GUIDE-001..002)
 */

export const GAME_CATALOG = [
  {
    id: 'carcassonne',
    pickId: 'hub-pick-carc',
    artId: 'hub-art-carc',
    title: 'CARCASSONNE',
    status: 'playable',
    category: 'Tile-Laying Strategy',
    players: '2–6p',
    duration: '30–45m',
    complexity: 'Medium',
    vibe: 'Spatial Tactics',
    accentColor: '#38bdf8',
    shortDescription:
      'Draw and place medieval terrain tiles to build sprawling cities, winding roads, and quiet monasteries. Claim features with your meeples and score points before your rivals steal your farms.',
    guide: {
      overview:
        'Players take turns drawing 1 terrain tile and connecting it seamlessly to the shared countryside. Place followers (meeples) on cities, roads, monasteries, or fields to score points as features complete—or at final scoring.',
      howToPlay: [
        'Draw 1 tile and rotate it [R] until its edges (city, road, field, river) match all adjacent tiles.',
        'Place the tile on any highlighted cyan ghost slot on the board.',
        'Optionally deploy 1 meeple (or special figure like Abbot, Big Meeple, Mayor, Wagon, or Barn) onto a feature on that tile.',
        'Any completed City, Road, or Monastery scores immediately and returns its meeples to their owners.',
        'When the tile stack runs out, unfinished features and Farmers score to crown the winner.',
      ],
      proTips: [
        'Farmers lie in fields until the very end and score 3 pts per completed adjacent city—share or steal big fields carefully!',
        'Watch your Abbey reserve tile (if Abbey & Mayor is active) to plug 4-sided holes and close stubborn cities.',
      ],
      expansionsOrModes:
        'Includes Base (72 tiles), Abbot & Gardens, The River (12), Inns & Cathedrals (18, unlocks 6th player), Traders & Builders (24), Princess & Dragon (30), The Tower (18), Abbey & Mayor (12), and 20th Anniversary (15).',
    },
  },
  {
    id: 'saboteur',
    pickId: 'hub-pick-sab',
    artId: 'hub-art-sab',
    title: 'SABOTEUR',
    status: 'playable',
    category: 'Hidden Role Tunnels',
    players: '2–12p',
    duration: '20–35m',
    complexity: 'Light',
    vibe: 'Social Deduction',
    accentColor: '#f59e0b',
    shortDescription:
      'Dig a branching underground mine toward three hidden vault cards while secret Saboteurs try to collapse your tools and lead you astray. Survive three rounds of suspicion and greed to hoard the most gold.',
    guide: {
      overview:
        'Each round, players receive secret roles—Gold Miners (or Blue/Green teams in Saboteur 2) vs. Saboteurs. Miners must connect an unbroken tunnel from the Start Ladder to the real Gold Vault before the deck runs out.',
      howToPlay: [
        'On your turn, play 1 Path Card to extend the mine (use [R] to flip 180°), OR play 1 Action Card, OR discard 1 card (1–3 in S2) to draw.',
        'Use Map cards to privately peek at a hidden Goal Vault, or Rockfall to blast a tunnel tile off the board.',
        'Break rivals’ Lamp, Pickaxe, or Cart to block them from building tunnels—or fix a teammate’s broken tool.',
        'If Miners reach the Gold Vault, they draft Gold cards; if the deck empties first, Saboteurs win the payout!',
      ],
      proTips: [
        'Don’t reveal your Saboteur role too early—a well-timed Rockfall or dead-end curve near the vaults is devastating.',
        'In Saboteur 2, watch out for Blue/Green Doors that block the rival team, and Profiteers/Geologists scoring side gold.',
      ],
      expansionsOrModes:
        'Supports Base Saboteur (3–10p, 110 cards) and full Saboteur 2 Expansion (2–12p, +50 cards, Bridges, Ladders, Doors, Crystals, Theft & Trapped).',
    },
  },
  {
    id: 'loveletter',
    pickId: 'hub-pick-ll',
    artId: 'hub-art-loveletter',
    title: 'LOVE LETTER',
    status: 'playable',
    category: 'Deduction & Cards',
    players: '2–6p',
    duration: '10–20m',
    complexity: 'Light',
    vibe: 'Quick Mindgames',
    accentColor: '#f472b6',
    shortDescription:
      'Hold just one secret courtier card and outlast rival suitors through sharp deduction and bold bluffs. Guess opponents’ hands with Guards or compare ranks with Barons to win the Princess’s favor.',
    guide: {
      overview:
        'A tiny deck of 16 (or 21) royal characters decides who delivers their letter to the Princess. Be the last player standing in a round—or hold the highest-value card when the deck runs dry—to earn a Favor Token.',
      howToPlay: [
        'Start each round with 1 secret card in hand (and 1 burned card set aside face-down).',
        'On your turn, draw 1 card (now holding 2) and play 1 card face-up, resolving its power.',
        'Countess Rule: If you ever hold Countess alongside King or Prince, you MUST play Countess.',
        'Handmaid protects you from all targeting until your next turn; discarding Princess eliminates you immediately.',
        'First player to reach the target Favor Tokens (3–6 depending on player count) wins the match.',
      ],
      proTips: [
        'Use the live Card Tracker in the sidebar to count remaining Guards, Princes, and the Princess before guessing!',
        'In the 21-card edition, playing a 0 Spy can earn +1 bonus Favor Token if no other survivor played one.',
      ],
      expansionsOrModes:
        'Toggle between Classic 16-Card Edition (2–4p) and Expanded 21-Card Edition (2–6p with Spy & Chancellor).',
    },
  },
  {
    id: 'skull',
    pickId: 'hub-pick-skull',
    artId: 'hub-art-skull',
    title: 'SKULL',
    status: 'playable',
    category: 'Pure Bluffing',
    players: '3–6p',
    duration: '15–25m',
    complexity: 'Light',
    vibe: 'Tense Bluffing',
    accentColor: '#ef4444',
    shortDescription:
      'The purest bluffing game ever made: stack Flower and Skull coasters face-down, then dare the table on how many Flowers you can flip. Flip a single Skull and you lose a disc forever.',
    guide: {
      overview:
        'Everyone starts with 3 Flowers and 1 Skull. Build stacks, raise the bid, and prove your nerve—score 2 successful challenges (or be the last player with discs left) to win.',
      howToPlay: [
        'Opening Phase: Every player simultaneously places 1 disc face-down onto their coaster mat.',
        'On your turn, either stack another disc from your hand OR open bidding (1 to total discs on table).',
        'Once bidding starts, players must either Raise the bid or Pass until only the highest bidder remains.',
        'The Challenger MUST flip all of their own discs first, then flip opponents’ top discs one-by-one until hitting the bid.',
        'All Flowers = +1 Point (Rose Mat); flip a Skull = lose 1 disc permanently!',
      ],
      proTips: [
        'Wait to drop your Skull until the table gets cocky—baiting a rival into bidding 4+ is how you eliminate them.',
        'Remember: you always have to flip your own stack first, so don’t overbid when your own Skull is buried!',
      ],
      expansionsOrModes:
        'Classic 3–6 player rules with Hotseat Privacy Curtain and remote per-seat disc isolation.',
    },
  },
  {
    id: 'coup',
    pickId: 'hub-pick-coup',
    artId: 'hub-art-coup',
    title: 'COUP',
    status: 'playable',
    category: 'Real-Time Bluffing',
    players: '2–6p',
    duration: '15–25m',
    complexity: 'Light',
    vibe: 'Ruthless Bluffing',
    accentColor: '#a855f7',
    shortDescription:
      'Claim any Influence role you want—Duke, Assassin, Captain, Ambassador, or Contessa—as long as nobody calls your bluff. Survive timed Challenge & Block windows to be the last power standing.',
    guide: {
      overview:
        'Each player holds 2 face-down Influence cards and 2 coins. Take general actions or claim character powers; any opponent can Challenge your claim or Block targeted attacks during live countdown windows.',
      howToPlay: [
        'On your turn, pick Income (+1c), Foreign Aid (+2c, blockable by Duke), Coup (7c, unblockable), or claim a Role.',
        'Claimed Role actions (Tax, Assassinate, Steal, Exchange) open a live CHALLENGE window for all opponents.',
        'If challenged: prove you hold the role (reshuffle & draw a replacement, challenger loses 1 Influence) or get caught bluffing (you lose 1 Influence).',
        'Targeted actions (Assassinate, Steal, Foreign Aid) open a BLOCK window—and blocks can also be challenged!',
        'Start a turn with 10+ coins? You MUST launch a Coup. Last player with hidden Influence wins.',
      ],
      proTips: [
        'Keep track of revealed dead cards—if 3 Dukes are already face-up on the table, nobody else can safely claim Duke!',
        'Bluffing Contessa when Assassinated on your last Influence is often worth the gamble.',
      ],
      expansionsOrModes:
        'Configurable reaction timer in Lobby/Setup: 5s Fast, 8s Standard, 12s Relaxed, or No Timer (Manual Pass).',
    },
  },
  {
    id: 'azul',
    pickId: 'hub-pick-azul',
    artId: 'hub-art-azul',
    title: 'AZUL',
    status: 'playable',
    category: 'Mosaic Drafting',
    players: '2–4p',
    duration: '25–40m',
    complexity: 'Medium',
    vibe: 'Chill Tactics',
    accentColor: '#38bdf8',
    shortDescription:
      'Draft shimmering stained-glass ASCII tiles from circular Factory displays to fill your Pattern Lines and decorate your 5×5 palace wall. Chain horizontal and vertical adjacencies while dodging costly Floor penalties.',
    guide: {
      overview:
        'Players draft matching color sets from Factories or the Center Pool, slot them into Pattern Lines, and score interconnected chains during Wall-Tiling. When any player completes a full horizontal row, final bonuses decide the winner.',
      howToPlay: [
        'Pick all tiles of ONE color from any Factory (pushing leftovers to Center) OR from the Center Pool.',
        'Place drafted tiles into a legal Pattern Line (same color, not full, and color not yet on that Wall row) or the Floor Line.',
        'Overflow tiles spill into the Floor Line (-1 to -3 pts per slot). First player to draft from Center takes the 1ST Marker.',
        'When all Factories & Center empty, completed Pattern Lines move 1 tile to the Wall and score contiguous horizontal + vertical chains.',
        'Game ends after a round where someone finishes a 5-tile row (+2/row, +7/col, +10/all-5-of-a-color).',
      ],
      proTips: [
        'Placing a tile that connects BOTH horizontally and vertically scores both chains at once!',
        'Watch opponents’ Pattern Lines—forcing them to take unwanted Center tiles into their Floor Line can swing the game.',
      ],
      expansionsOrModes:
        'Full 100-tile Bag & Lid cycle, colorblind-accessible geometric ASCII patterns, and live overflow previews.',
    },
  },
  {
    id: 'deepsea',
    pickId: 'hub-pick-dsa',
    artId: 'hub-art-deepsea',
    title: 'DEEP SEA ADVENTURE',
    status: 'playable',
    category: 'Push-Your-Luck',
    players: '2–6p',
    duration: '20–30m',
    complexity: 'Light',
    vibe: 'Greedy Panic',
    accentColor: '#2dd4bf',
    shortDescription:
      'Descend from a shared submarine into a bioluminescent trench where every treasure you carry drains the group’s single 25-unit Oxygen tank. Turn back before the air runs out—or drown and sink your loot to the abyss.',
    guide: {
      overview:
        'Over 3 rounds, divers plunge down a 32-chip ruin path collecting hidden-value relics. Every carried chip drains 1 O₂ per turn and slows your dice roll—only divers who make it back to the Submarine bank their points.',
      howToPlay: [
        'Turn Step 1: Subtract your carried chip count from the shared 25 O₂ tank (if O₂ hits 0, you still finish your turn, then the round ends!).',
        'Turn Step 2: If diving DOWN outside the Sub, you may permanently turn UP toward the surface.',
        'Turn Step 3: Roll 2 special dice (2–6) minus your carried chip count, leapfrogging over occupied diver spaces.',
        'Turn Step 4: Pick up the ruin chip under you (leaving a Blank space) OR drop a chip onto a Blank space.',
        'Drowned divers’ loot bundles into 3-chip stacks at the bottom; Blank spaces compress out between rounds.',
      ],
      proTips: [
        'Carrying 3+ chips drastically shrinks your movement—grab high-tier relics or turn UP early before others drain the tank!',
        'If O₂ is critically low, dropping a low Tier 1 chip on a Blank space can give you the +1 movement needed to reach the Sub.',
      ],
      expansionsOrModes:
        'Full 3-round expedition with 4 depth tiers, leapfrogging physics, and 3-chip drowned bundle compression.',
    },
  },

  // ================= COMING SOON ROSTER (6 GAMES) =================
  {
    id: 'wavelength',
    pickId: 'hub-pick-wavelength',
    artId: 'hub-art-wavelength',
    title: 'WAVELENGTH',
    status: 'playable',
    category: 'Voice-Chat Party',
    players: '2–12p',
    duration: '15–30m',
    complexity: 'Light',
    vibe: 'Debate & Vibes',
    accentColor: '#f472b6',
    shortDescription:
      'One Psychic gives a single clue along a wild binary spectrum like Hot ↔ Cold or Underrated ↔ Overrated. Everyone else debates fiercely over where to aim the neon radar dial.',
    guide: {
      overview:
        'A social guessing game where players try to read each other’s minds. Each round, a secret target zone sits somewhere on a 0–100% spectrum, and only the Psychic knows where it is.',
      howToPlay: [
        'Draw a binary spectrum card (e.g., "Rough ↔ Smooth" or "Good Movie ↔ Bad Movie").',
        'The Psychic secretly views the target bullseye location and gives ONE clue matching that spot.',
        'The team discusses the clue and rotates the ASCII radar dial to lock in their guess.',
        'Reveal the bullseye! Score 4 pts for dead-center, 3 or 2 pts for adjacent wedges.',
      ],
      proTips: [
        'Think about how your specific group of friends interprets words—context beats dictionary definitions!',
        'Avoid clues that sit at 50% unless you want your team arguing in circles.',
      ],
      expansionsOrModes: 'Planned: Classic 2-Team Battle & Co-op High-Score Mode.',
    },
  },
  {
    id: 'incangold',
    pickId: 'hub-pick-incangold',
    artId: 'hub-art-incangold',
    title: 'INCAN GOLD',
    status: 'playable',
    category: 'Simultaneous Push-Your-Luck',
    players: '3–8p',
    duration: '15–20m',
    complexity: 'Light',
    vibe: 'Temple Greed',
    accentColor: '#facc15',
    shortDescription:
      'Venture deeper into a cursed temple each turn, splitting glowing rubies evenly among everyone who dares to stay. Secretly flee back to camp before the second matching Hazard springs and wipes you out!',
    guide: {
      overview:
        'Across 5 temple expeditions, everyone simultaneously reveals whether they will Press On or Retreat. Stay to claim newly revealed gems and leftover path loot—but if two identical traps appear, everyone still inside loses everything from that run.',
      howToPlay: [
        'Flip 1 Temple Card: Treasure splits evenly among explorers still inside, with remainder gems left on the path.',
        'Artifact cards sit on the path and can only be claimed if a single lone explorer retreats to snatch them.',
        'Every player secretly chooses STAY or LEAVE and reveals simultaneously.',
        'Retreating players split any leftover gems on the path and bank their haul safely in their tent.',
        'If a second matching Hazard (Spider, Snake, Lava, Mummy, Cave-in) flips, remaining explorers flee empty-handed!',
      ],
      proTips: [
        'Retreating alone when a 10-point Artifact is sitting on the path is often better than splitting 3 rubies.',
        'Count which Hazards have already appeared—once 1 Lava is out, the next flip could be fatal.',
      ],
      expansionsOrModes: 'Planned: Simultaneous secret voting + animated ASCII torchlight path.',
    },
  },
  {
    id: 'hanabi',
    pickId: 'hub-pick-hanabi',
    artId: 'hub-art-hanabi',
    title: 'HANABI',
    status: 'playable',
    category: 'Co-op Reverse-Info',
    players: '2–5p',
    duration: '20–30m',
    complexity: 'Medium',
    vibe: 'Co-op Puzzle',
    accentColor: '#38bdf8',
    shortDescription:
      'A brilliant cooperative puzzle where you see everyone else’s hand—but never your own! Spend precious Clue tokens to guide teammates into launching five ascending 1→5 firework stacks before fuses blow.',
    guide: {
      overview:
        'Work together to build 5 color-coded firework stacks in strict 1-2-3-4-5 order. Communication is strictly limited to spending Clue tokens to point out all cards of one color or one number in a teammate’s hand.',
      howToPlay: [
        'On your turn, choose 1 action: Give a Clue (costs 1 Clue token), Discard a card (+1 Clue token), or Play a card.',
        'Clues must accurately highlight EVERY card in a teammate’s hand matching your chosen color or number.',
        'Playing the next needed number in a color stack advances the firework; playing a wrong card costs 1 of 3 Fuse tokens!',
        'Score up to 25 points (5×5) before the deck empties or the 3rd Fuse explodes.',
      ],
      proTips: [
        'Never discard a card if you aren’t sure it’s safe—especially 5s, since there is only 1 copy of each 5!',
        'A clue given right before someone’s turn usually means "Play this card now" or "Save this important card."',
      ],
      expansionsOrModes: 'Planned: Standard 5-Color + Rainbow 6th Firework variant.',
    },
  },
  {
    id: 'scout',
    pickId: 'hub-pick-scout',
    artId: 'hub-art-scout',
    title: 'SCOUT',
    status: 'playable',
    category: 'Climbing Card Game',
    players: '2–5p',
    duration: '15–20m',
    complexity: 'Light',
    vibe: 'Clever Combos',
    accentColor: '#fb923c',
    shortDescription:
      'Dual-sided cards and one golden rule: you can NEVER reorder your hand! Flip your whole hand once at round start, then play stronger sets/runs or Scout cards off the table to build monstrous combos.',
    guide: {
      overview:
        'Each card has two numbers (top and bottom). At the start of a round you may flip your entire hand upside-down, then take turns beating the active combo on the table or scouting a card from it into any slot in your hand.',
      howToPlay: [
        'At round start, inspect both orientations of your dealt hand and lock in which side is up (no rearranging!).',
        'On your turn, SHOW a stronger combo of adjacent cards (longer length, or same length with higher rank; Sets beat Runs).',
        'OR SCOUT 1 card from either end of the active table set and insert it anywhere in your hand (giving the table owner +1 VP).',
        'Once per round you may SCOUT & SHOW in the same turn!',
        'Round ends when someone empties their hand or everyone else Scouts; remaining cards in hand count as -1 pt each.',
      ],
      proTips: [
        'Scouting a card into the gap between two matching cards can turn a weak hand into a 4-of-a-kind!',
        'Save your once-per-round Scout & Show token for a clutch defensive steal.',
      ],
      expansionsOrModes: 'Planned: 2p Duel rules & 3–5p Standard Circus Tour.',
    },
  },
  {
    id: 'splendor',
    pickId: 'hub-pick-splendor',
    artId: 'hub-art-splendor',
    title: 'SPLENDOR',
    status: 'playable',
    category: 'Engine Builder',
    players: '2–4p',
    duration: '25–35m',
    complexity: 'Light-Med',
    vibe: 'Crisp Engine',
    accentColor: '#4ade80',
    shortDescription:
      'Collect faceted ASCII gem tokens to buy development mines that grant permanent gem discounts. Chain your engine into high-prestige cards and attract Renaissance Nobles to race to 15 points.',
    guide: {
      overview:
        'Spend Emerald, Sapphire, Ruby, Diamond, Onyx, and Gold Wild tokens to purchase Tier I–III Development Cards. Every card you own acts as a permanent gem toward future purchases—race to 15 Prestige Points.',
      howToPlay: [
        'On your turn, choose 1 action: Take 3 different colored gem tokens, OR take 2 of the same color (if 4+ remain).',
        'OR Reserve 1 card from the table/deck (gaining +1 Gold Wild token, max 3 reserved).',
        'OR Purchase a face-up or reserved card using your tokens + permanent card discounts.',
        'At end of turn, if your card discounts match a Noble’s requirement, that Noble visits you automatically (+3 pts)!',
      ],
      proTips: [
        'Focus on 2–3 gem colors early so you can buy Tier II cards for free or nearly free mid-game.',
        'Reserving a card an opponent desperately needs (and snagging a Gold Wild) is a classic tempo swing.',
      ],
      expansionsOrModes: 'Planned: Base 15-pt Race + Cities of Splendor module.',
    },
  },
  {
    id: 'cartographers',
    pickId: 'hub-pick-cartographers',
    artId: 'hub-art-cartographers',
    title: 'CARTOGRAPHERS',
    status: 'playable',
    category: 'Flip-and-Write',
    players: '1–10p',
    duration: '30–40m',
    complexity: 'Medium',
    vibe: 'Spatial Puzzle',
    accentColor: '#a78bfa',
    shortDescription:
      'Everyone draws from the same shared Explore deck onto their own 11×11 ASCII kingdom map simultaneously. Rotate and paint Forests, Villages, Farms, and Rivers to score rotating seasonal decrees—while dodging Ambush monsters!',
    guide: {
      overview:
        'Over 4 Seasons (Spring, Summer, Autumn, Winter), reveal Explore cards showing polyomino shapes and terrain types. Place them cleverly on your 11×11 grid to satisfy two active Scoring Edicts per season.',
      howToPlay: [
        'Reveal an Explore card showing a shape (rotated/flipped freely) and 1–2 terrain choices.',
        'Every player simultaneously paints that shape onto open squares on their own 11×11 kingdom grid.',
        'Ruins cards force your next shape onto a Ruins space; Ambush cards let neighbors draw purple Monsters onto your map!',
        'When a Season’s time threshold is reached, score its two active Edicts + Coins minus empty spaces next to Monsters.',
      ],
      proTips: [
        'Plan ahead for future seasons—Edicts B & C score in Summer, C & D in Autumn, and D & A in Winter!',
        'Surround Mountains on all 4 orthogonal sides early to earn bonus Coins every single season.',
      ],
      expansionsOrModes: 'Planned: Solo High-Score & Simultaneous 2–10p Multiplayer.',
    },
  },
  {
    id: 'shadowchancellor',
    pickId: 'hub-pick-shadowchancellor',
    artId: 'hub-art-shadowchancellor',
    title: 'SHADOW CHANCELLOR',
    status: 'playable',
    category: 'Social Deduction',
    players: '5–10p',
    duration: '25–45m',
    complexity: 'Medium',
    vibe: 'Secret Parliament',
    accentColor: '#facc15',
    shortDescription:
      'Secret Reformists and Autocrats clash in a tense 5–10 player Parliament. Nominate Chancellors, cast hidden JA/NEIN ballots, enact Reform or Authoritarian laws, and unmask—or elect—the Shadow Chancellor.',
    guide: {
      overview:
        'Players are secretly divided into Reformists (majority) and Autocrats (Conspirators + 1 Shadow Chancellor). Reformists win by enacting 5 Reform Laws or executing the Shadow Chancellor; Autocrats win by enacting 6 Autocrat Laws or electing the Shadow Chancellor after 3+ Autocrat Laws.',
      howToPlay: [
        'Each round, the President nominates an eligible Chancellor (respecting Term Limits: last Chancellor always ineligible; last President ineligible when > 5 living players).',
        'All living Senators cast a simultaneous secret JA or NEIN ballot. If > 50% vote JA, the government forms; otherwise the Election Chaos Tracker advances (at 3/3, the top Policy Tile is enacted automatically!).',
        'Legislative Session: President draws 3 Policy Tiles, discards 1 face-down, and passes 2 to the Chancellor, who discards 1 and enacts 1.',
        'Autocrat Laws 1–5 unlock Presidential Executive Powers (Investigate Loyalty, Special Election, Policy Peek, Execution) and Veto Power at 5 Autocrat Laws.',
      ],
      proTips: [
        'In 5–6 player games the Shadow Chancellor and Conspirator know each other; in 7–10 player games the Shadow Chancellor plays blind!',
        'Watch voting patterns carefully when 3+ Autocrat Laws are on the board—one careless JA vote can hand victory to the Shadow Chancellor.',
      ],
      expansionsOrModes: 'Full 5–10 player scaling (5–6p, 7–8p, 9–10p Executive Tracks) + Veto & Chaos rules.',
    },
  },
  {
    id: 'signalintruder',
    pickId: 'hub-pick-signalintruder',
    artId: 'hub-art-signalintruder',
    title: 'SIGNAL INTRUDER',
    status: 'playable',
    category: 'Social Deduction',
    players: '3–10p',
    duration: '15–30m',
    complexity: 'Light',
    vibe: 'Spy Interrogation',
    accentColor: '#2dd4bf',
    shortDescription:
      'Every Agent shares the same secret location and a unique role—except the Signal Intruder, who knows nothing! Interrogate suspects before the neon countdown hits 0:00, or use optional TV Stage Mode for living-room play.',
    guide: {
      overview:
        'Over 1, 3, or 5 timed rounds (5/8/10 min), Agents try to unmask the Intruder through sharp, subtle questions, while the Intruder tries to blend in and deduce the secret location from the 30-location grid.',
      howToPlay: [
        'Each round, Agents receive the same secret Location + a unique Role; the Intruder receives no location.',
        'Players question each other aloud starting with the highlighted First Questioner. Tap locations in your grid to cross them out.',
        'Click [!] ACCUSE to pause the clock and trigger a unanimous GUILTY vote—or the Intruder may click [🎯] GUESS LOCATION at any time to win instantly if right!',
        'Optional TV / Stage Display Mode turns the Host screen into a public big-screen clock + QR + 30-location grid with zero secrets.',
      ],
      proTips: [
        'Ask questions specific enough to expose someone who does not know the location, yet vague enough not to give it away to the Intruder!',
        'Use Tap to Hide Role on your phone if friends are sitting nearby.',
      ],
      expansionsOrModes: '30 Bilingual Locations (EN & RO), 1–2 Intruders (7–10p), and Optional TV / Stage Display Mode.',
    },
  },
  {
    id: 'whist',
    pickId: 'hub-pick-whist',
    artId: 'hub-art-whist',
    title: 'ROMANIAN WHIST',
    status: 'playable',
    category: 'Trick-Taking',
    players: '3–6p',
    duration: '25–45m',
    complexity: 'Medium',
    vibe: 'Pe Frunte & Streaks',
    accentColor: '#facc15',
    shortDescription:
      'Classic 3–6 player Romanian Whist with exact-bid contracts, compulsory trumping, 1-card Forehead (Pe frunte) rounds, and +10/-10 5-streak bonuses across 1–8–1 or Quick schedules.',
    guide: {
      overview:
        'Bid the exact number of tricks you will win each hand across a rising-and-falling schedule (1 to 8 cards and back). Exact bids score +5 + bid; misses lose the difference. Hit 5 exact bids in a row for a +10 Premiu bonus!',
      howToPlay: [
        'Deck scales to 8 cards per player (24/32/40/48 cards for 3/4/5/6p). A face-up card sets Trump on 1–7 card hands; 8-card hands are No Trump.',
        'Bidding proceeds clockwise; the Dealer cannot make the sum of all bids equal the number of cards dealt.',
        'Must follow suit if able; if void, must play Trump (compulsory trump). Optional Mandatory Overtrumping & No 3 consecutive 0-bids toggles.',
        'On 1-card Forehead (Pe frunte) hands, you see every opponent’s card while your own card stays hidden until played!',
      ],
      proTips: [
        'On Pe frunte hands, watch whether opponents hold high Aces or Trump before bidding 1!',
        'Protecting a 4-hand win streak for the +10 Premiu is often worth playing conservatively.',
      ],
      expansionsOrModes: 'Schedules (1–8–1, 8–1–8, Quick), 1-Card Modes (Forehead / Regular / Blind), Streaks (+10/+5/Off), Mandatory Overtrumping.',
    },
  },
];

export function getGameById(id) {
  return GAME_CATALOG.find((g) => g.id === id) || null;
}

export const RO_GAME_OVERLAYS = {
  carcassonne: {
    title: 'CARCASSONNE',
    category: 'Strategie cu Piese',
    vibe: 'Tactică Spațială',
    shortDescription:
      'Extrage și plasează piese de teren medieval pentru a construi cetăți întinse, drumuri șerpuite și mănăstiri liniștite. Revendică zonele cu supușii tăi și acumulează puncte înainte ca rivalii să-ți fure câmpiile.',
    guide: {
      overview:
        'Jucătorii extrag pe rând câte o piesă de teren și o conectează la peisajul comun. Plasează supuși (meeples) pe cetăți, drumuri, mănăstiri sau câmpii pentru a puncta la finalizarea construcțiilor sau la sfârșitul meciului.',
      howToPlay: [
        'Extrage 1 piesă și rotește-o [R] până când marginile (cetate, drum, câmp, râu) se potrivesc cu piesele vecine.',
        'Plasează piesa pe orice slot evidențiat cu cyan pe tablă.',
        'Opțional, așază 1 supus (sau figurină specială: Stareț, Supus Mare, Primar, Căruță sau Hambar) pe o zonă de pe acea piesă.',
        'Orice Cetate, Drum sau Mănăstire completată punctează imediat și își eliberează supușii.',
        'Când teancul de piese se termină, construcțiile neterminate și Țăranii punctează pentru a desemna câștigătorul.',
      ],
      proTips: [
        'Țăranii rămân pe câmpii până la final și aduc 3 puncte per cetate completată adiacentă — împarte sau fură câmpiile mari cu grijă!',
        'Folosește piesa de rezervă Abație (când extensia Abbey & Mayor este activă) pentru a astupa goluri de 4 laturi și a închide cetăți dificile.',
      ],
      expansionsOrModes:
        'Include Jocul de Bază (72 piese), Starețul & Grădinile, Râul (12), Hanuri & Catedrale (18, deblochează al 6-lea jucător), Negustori & Constructori (24), Prințesa & Dragonul (30), Turnul (18), Abația & Primarul (12) și Aniversarea de 20 de Ani (15).',
    },
  },
  saboteur: {
    title: 'SABOTEUR',
    category: 'Roluri Ascunse în Mină',
    vibe: 'Deducție Socială',
    shortDescription:
      'Sapă o mină ramificată spre trei cărți de comoară ascunse, în timp ce Sabotorii secreți încearcă să-ți strice uneltele și să te rătăcească. Supraviețuiește trei runde de suspiciune și lăcomie pentru a strânge cel mai mult aur.',
    guide: {
      overview:
        'În fiecare rundă, jucătorii primesc roluri secrete — Căutători de Aur (sau echipele Albastru/Verde în Saboteur 2) vs. Sabotori. Căutătorii trebuie să lege un tunel neîntrerupt de la Scară până la Seiful cu Aur înainte să se termine pachetul.',
      howToPlay: [
        'În tura ta, joacă 1 Carte de Tunel pentru a extinde mina (apasă [R] pentru a roti 180°), SAU joacă 1 Carte de Acțiune, SAU decartează 1 carte (1–3 în S2) pentru a trage alta.',
        'Folosește Harta pentru a privi în secret un Seif ascuns, sau Surparea pentru a distruge un tunel de pe tablă.',
        'Strică Lampa, Târnăcopul sau Vagonetul rivalilor pentru a-i bloca — sau repară unealta unui coleg.',
        'Dacă Căutătorii ajung la Aur, aleg pepite; dacă pachetul se termină înainte, Sabotorii câștigă runda!',
      ],
      proTips: [
        'Nu-ți dezvălui rolul de Sabotor prea devreme — o Surpare sau o fundătură plasată la momentul potrivit lângă seifuri este devastatoare.',
        'În Saboteur 2, fii atent la Ușile Albastre/Verzi care blochează echipa adversă și la Profitori/Geologi.',
      ],
      expansionsOrModes:
        'Include Saboteur de Bază (3–10j, 110 cărți) și extensia completă Saboteur 2 (2–12j, +50 cărți, Poduri, Scări, Uși, Cristale, Furt și Capcană).',
    },
  },
  loveletter: {
    title: 'LOVE LETTER',
    category: 'Deducție & Cărți',
    vibe: 'Joc Rapid de Minte',
    shortDescription:
      'Păstrează o singură carte secretă în mână și elimină-ți rivalii prin deducție ascuțită și cacealmaje curajoase. Ghicește cărțile adversarilor cu Garda sau compară rangurile cu Baronul pentru a câștiga favoarea Prințesei.',
    guide: {
      overview:
        'Un pachet mic de 16 (sau 21) personaje regale decide cine își livrează scrisoarea Prințesei. Rămâi ultimul în rundă — sau deține cartea cu valoarea cea mai mare la finalul pachetului — pentru a câștiga un Jeton de Favoare.',
      howToPlay: [
        'Începe fiecare rundă cu 1 carte secretă în mână (și 1 carte arsă pusă deoparte cu fața în jos).',
        'În tura ta, trage 1 carte (vei avea 2) și joacă 1 carte cu fața în sus, aplicându-i efectul.',
        'Regula Contesei: Dacă ai Contesa împreună cu Regele sau Prințul, TREBUIE să joci Contesa.',
        'Camerista te protejează până la tura următoare; decartarea Prințesei te elimină imediat din rundă.',
        'Primul jucător care atinge numărul țintă de Jetoane de Favoare (3–6) câștigă meciul.',
      ],
      proTips: [
        'Folosește Contorul de Cărți din bara laterală pentru a vedea câte Gărzi, Prinți sau Prințesa au mai rămas!',
        'În ediția cu 21 de cărți, un Spion (0) jucat îți poate aduce +1 Jeton bonus la finalul rundei.',
      ],
      expansionsOrModes:
        'Comută între Ediția Clasică cu 16 Cărți (2–4j) și Ediția Extinsă cu 21 de Cărți (2–6j cu Spion și Cancelar).',
    },
  },
  skull: {
    title: 'SKULL',
    category: 'Cacealma Pură',
    vibe: 'Bluff Tensionat',
    shortDescription:
      'Cel mai pur joc de bluff creat vreodată: așază discuri cu Flori și Cranii cu fața în jos, apoi provoacă masa la câte Flori poți întoarce. Întoarce un singur Craniu și pierzi un disc pentru totdeauna.',
    guide: {
      overview:
        'Fiecare jucător începe cu 3 Flori și 1 Craniu. Construiește teancuri, licitează și dovedește-ți sângele rece — reușește 2 provocări (sau rămâi ultimul cu discuri) pentru a câștiga.',
      howToPlay: [
        'Faza de Deschidere: Toți jucătorii plasează simultan 1 disc cu fața în jos pe suportul lor.',
        'În tura ta, fie mai adaugi 1 disc din mână pe teanc, fie deschizi licitația (de la 1 până la totalul discurilor de pe masă).',
        'După ce începe licitația, jucătorii pot doar să Crească suma sau să zică Pas până rămâne un singur licitator.',
        'Provocatorul TREBUIE să-și întoarcă mai întâi toate propriile discuri, apoi pe ale adversarilor până atinge suma.',
        'Numai Flori = +1 Punct; dacă lovești un Craniu = pierzi permanent 1 disc!',
      ],
      proTips: [
        'Așteaptă cu Craniul până când ceilalți devin prea încrezători — să atragi un rival într-o licitație de 4+ este fatal pentru el.',
        'Nu uita: îți întorci întotdeauna propriul teanc primul, așa că nu supralicita dacă ai Craniul îngropat acolo!',
      ],
      expansionsOrModes:
        'Reguli clasice 3–6 jucători cu Cortină de Confidențialitate Hotseat și izolare strictă pe scaun în multiplayer.',
    },
  },
  coup: {
    title: 'COUP',
    category: 'Bluff în Timp Real',
    vibe: 'Cacealma Nemiloasă',
    shortDescription:
      'Revendică orice rol de Influență dorești — Duce, Asasin, Căpitan, Ambasador sau Contesă — cât timp nimeni nu-ți contestă cacealmaua. Supraviețuiește ferestrelor cronometrate de Provocare și Blocare.',
    guide: {
      overview:
        'Fiecare jucător are 2 cărți de Influență ascunse și 2 monede. Execută acțiuni generale sau pretinde puteri ale personajelor; orice adversar te poate contesta sau bloca în ferestre cronometrate.',
      howToPlay: [
        'În tura ta, alege Venit (+1m), Ajutor Extern (+2m, blocabil de Duce), Lovitură de Stat (7m, de neblocat) sau pretinde un Rol.',
        'Acțiunile de Rol (Taxă, Asasinat, Furt, Schimb) deschid o fereastră live de PROVOCARE.',
        'Dacă ești provocat: arată că ai rolul (îl amesteci în pachet și tragi altul, provocatorul pierde 1 Influență) sau ești prins mințind (pierzi 1 Influență).',
        'Acțiunile țintite deschid o fereastră de BLOCARE — iar blocările pot fi și ele provocate!',
        'Începi tura cu 10+ monede? Ești OBLIGAT să dai Lovitură de Stat. Ultimul cu Influență ascunsă câștigă.',
      ],
      proTips: [
        'Urmărește cărțile dezvăluite — dacă 3 Duci sunt deja morți pe masă, nimeni nu mai poate pretinde Ducele!',
        'Să blufezi Contesa când ești Asasinat pe ultima Influență merită aproape mereu riscul.',
      ],
      expansionsOrModes:
        'Temporizator configurabil în Lobby/Setup: 5s Rapid, 8s Standard, 12s Relaxat sau Fără Timer.',
    },
  },
  azul: {
    title: 'AZUL',
    category: 'Mozaic & Strategie',
    vibe: 'Tactică Relaxată',
    shortDescription:
      'Alege plăcuțe strălucitoare de mozaic ASCII din Fabricile circulare pentru a-ți umple Liniile de Model și a decora peretele palatului 5×5. Creează lanțuri orizontale și verticale evitând penalizările de pe Podea.',
    guide: {
      overview:
        'Jucătorii aleg seturi de o singură culoare din Fabrici sau din Centru și le așază pe Liniile de Model pentru a puncta lanțuri conectate pe Perete. Când cineva completează un rând întreg de 5, bonusurile finale decid câștigătorul.',
      howToPlay: [
        'Ia toate plăcuțele de O CULOARE dintr-o Fabrică (restul merg în Centru) SAU din Centru.',
        'Așază-le pe o Linie de Model legală (aceeași culoare, neplină și culoarea încă lipsă pe acel rând de Perete) sau pe Podea.',
        'Surplusul cade pe Podea (-1 până la -3 pct). Primul care ia din Centru primește Jetonul 1ST.',
        'Când Fabricile și Centrul se golesc, liniile pline mută 1 plăcuță pe Perete și punctează lanțurile orizontale + verticale.',
        'Meciul se încheie după runda în care cineva termină un rând de 5 (+2/rând, +7/coloană, +10/toate 5 dintr-o culoare).',
      ],
      proTips: [
        'O plăcuță care leagă ATÂT un lanț orizontal cât și unul vertical punctează ambele lanțuri simultan!',
        'Urmărește tablele adversarilor — să-i forțezi să ia plăcuțe nedorite pe Podea le poate ruina scorul.',
      ],
      expansionsOrModes:
        'Ciclu complet de 100 de plăcuțe Sac & Capac, modele geometrice distincte pentru daltonici și previzualizare de surplus.',
    },
  },
  deepsea: {
    title: 'DEEP SEA ADVENTURE',
    category: 'Forțează-ți Norocul',
    vibe: 'Panică Lacomă',
    shortDescription:
      'Coboară din submarinul comun într-o fosă bioluminescentă unde fiecare comoară cărată consumă din singurul rezervor de 25 Oxigen al grupului. Întoarce-te la timp — sau îneacă-te și scufundă-ți prada.',
    guide: {
      overview:
        'Pe parcursul a 3 runde, scafandrii coboară pe o potecă de 32 de ruine cu valori ascunse. Fiecare comoară cărată consumă 1 O₂ pe tură și îți încetinește zarurile — doar cine ajunge înapoi în Submarin își pune punctele la adăpost.',
      howToPlay: [
        'Pasul 1: Scade numărul de comori cărate din rezervorul comun de 25 O₂ (dacă O₂ ajunge la 0, îți termini tura, apoi runda se încheie!).',
        'Pasul 2: Dacă cobori în afara Submarinului, poți alege să te întorci permanent ÎN SUS spre suprafață.',
        'Pasul 3: Aruncă 2 zaruri speciale (2–6) minus numărul de comori cărate, sărind peste spațiile ocupate de alți scafandri.',
        'Pasul 4: Ridică relicva de sub tine (lăsând un spațiu Gol) SAU lasă jos o comoară pe un spațiu Gol.',
        'Comorile celor înecați se adună în pachete de câte 3 la fund; spațiile Goale se comprimă între runde.',
      ],
      proTips: [
        'Să cari 3+ comori îți taie dramatic viteza — ia relicve de nivel mare sau întoarce-te devreme!',
        'Dacă O₂ e critic, lasă jos o comoară de Nivel 1 pe un spațiu Gol ca să câștigi +1 mișcare spre Submarin.',
      ],
      expansionsOrModes:
        'Expediție completă de 3 runde cu 4 niveluri de adâncime, sărituri peste scafandri și pachete de înecați.',
    },
  },
  wavelength: {
    title: 'WAVELENGTH',
    category: 'Joc de Petrecere',
    vibe: 'Dezbateri & Vibe',
    shortDescription:
      'Un Clarvăzător dă un singur indiciu pe un spectru nebun precum Rece ↔ Fierbinte sau Subestimat ↔ Supraestimat. Restul echipei dezbate aprins unde să fixeze acul radarului neon.',
    guide: {
      overview:
        'Un joc social de citit gândurile. În fiecare rundă, o zonă țintă secretă se află undeva pe un spectru 0–100%, iar doar Clarvăzătorul știe poziția exactă.',
      howToPlay: [
        'Extrage un spectru binar (ex: "Moale ↔ Tare" sau "Film Prost ↔ Capodoperă").',
        'Clarvăzătorul vede în secret zona țintă și dă UN indiciu potrivit acelei poziții.',
        'Echipa discută indiciul și trage acul radarului ASCII pentru a bloca răspunsul.',
        'Dezvăluie ținta! Primești 4 pct în centru, 3 sau 2 pct pe zonele adiacente.',
      ],
      proTips: [
        'Gândește-te cum interpretează grupul tău de prieteni cuvintele — contextul bate dicționarul!',
        'Evită indiciile de 50% dacă nu vrei ca echipa să se certe la nesfârșit.',
      ],
      expansionsOrModes:
        'Include Mod Echipe (primul la 10 pct cu regulă de recuperare + vot Stânga/Dreapta) și Mod Co-op (7 runde). Suportă EN/RO sincronizat!',
    },
  },
  incangold: {
    title: 'INCAN GOLD',
    category: 'Push-Your-Luck Simultan',
    vibe: 'Lăcomie în Templu',
    shortDescription:
      'Aventurează-te tot mai adânc într-un templu blestemat, împărțind rubinele strălucitoare între cei care îndrăznesc să rămână. Fugi în secret spre tabără înainte să apară a doua capcană identică!',
    guide: {
      overview:
        'Pe parcursul a 5 expediții, toți exploratorii dezvăluie simultan dacă Merg Mai Departe sau se Retrag. Rămâi pentru a împărți comorile noi — dar la al doilea pericol identic, toți cei dinăuntru pierd tot ce au în buzunar.',
      howToPlay: [
        'Întoarce 1 Carte de Templu: Comoara se împarte egal între exploratorii rămași, iar restul rămâne pe potecă.',
        'Artefactele (5 sau 10 pietre) pot fi luate DOAR dacă un singur explorator se retrage singur într-o tură.',
        'Fiecare jucător alege în secret MERG MAI DEPARTE sau RETRAGERE și dezvăluie simultan.',
        'Cei care se retrag își pun buzunarul la adăpost în Cufăr și împart resturile de pe potecă.',
        'Dacă apare al 2-lea Pericol identic (Șerpi, Păianjeni, Mumie, Lavă, Bolovan), templul se prăbușește!',
      ],
      proTips: [
        'Să te retragi singur când un Artefact de 10 puncte e pe potecă bate adesea împărțirea a 3 rubine.',
        'Ține minte ce pericole au ieșit deja — odată ce a apărut 1 Lavă, următoarea poate fi fatală.',
      ],
      expansionsOrModes:
        '5 expediții complete cu eliminare permanentă a capcanei care a declanșat prăbușirea.',
    },
  },
  hanabi: {
    title: 'HANABI',
    category: 'Co-op Informație Inversă',
    vibe: 'Puzzle Cooperativ',
    shortDescription:
      'Un puzzle cooperativ genial în care vezi cărțile tuturor celorlalți — dar niciodată pe ale tale! Cheltuiește jetoane de Indiciu pentru a ghida colegii să lanseze 5 artificii 1→5 înainte să explodeze fitilele.',
    guide: {
      overview:
        'Colaborați pentru a construi 5 șiruri de artificii în ordine strictă 1-2-3-4-5. Comunicarea este limitată strict la oferirea de Indicii de Culoare sau Număr către colegi.',
      howToPlay: [
        'În tura ta, alege 1 acțiune: Oferă un Indiciu (costă 1 jeton), Decartează (+1 jeton Indiciu) sau Joacă o carte.',
        'Indiciile marchează automat TOATE cărțile din mâna colegului care au culoarea sau numărul ales.',
        'Dacă joci numărul următor necesar pe culoarea respectivă, artificiul crește; altfel declanșezi 1 Lovitură de Fitil!',
        'Obține scor maxim (25 sau 30) înainte să se termine pachetul sau să atingi 3 Lovituri.',
      ],
      proTips: [
        'Nu decarta o carte dacă nu ești sigur că e inutilă — mai ales cărțile de 5, fiindcă există doar un exemplar din fiecare!',
        'Un indiciu primit chiar înaintea turei tale înseamnă de obicei „Joacă această carte acum”.',
      ],
      expansionsOrModes:
        'Include modul Clasic (50 cărți, max 25) și extensia opțională Curcubeu (al 6-lea șir, 60 cărți, max 30).',
    },
  },
  scout: {
    title: 'SCOUT',
    category: 'Cărți & Combinații',
    vibe: 'Combo-uri Istețe',
    shortDescription:
      'Cărți cu două fețe și o regulă de aur: NU îți poți reordona niciodată mâna! Întoarce-ți toată mâna o dată la început de rundă, apoi joacă formații mai tari sau recrutează cărți de pe masă.',
    guide: {
      overview:
        'Fiecare carte are două numere (sus și jos). La începutul rundei poți întoarce întreaga mână cu susul în jos, apoi bați formația de pe masă sau iei o carte de la capătul ei și o inserezi oriunde în mână.',
      howToPlay: [
        'La începutul rundei, alege orientarea mâinii (Păstrează sau Întoarce 180°). Nu ai voie să muți cărțile între ele!',
        'În tura ta, JOACĂ (SHOW) o combinație adiacentă mai puternică (mai multe cărți, sau același număr unde Setul bate Suita).',
        'SAU RECRUTEAZĂ (SCOUT) o carte de la capătul stâng/drept al mesei și insereaz-o în orice gol din mâna ta (+1 VP proprietarului).',
        'O dată pe rundă poți folosi jetonul SCOUT & SHOW pentru a recruta și a juca imediat!',
        'Runda se termină când cineva își golește mâna sau când formația lui rămâne nebătută un tur complet.',
      ],
      proTips: [
        'Să inserezi o carte recrutată între două cărți identice îți poate transforma mâna într-un Set de 4!',
        'Păstrează jetonul Scout & Show pentru un furt decisiv la final de rundă.',
      ],
      expansionsOrModes:
        'Reguli complete pentru 2–5 jucători (inclusiv 3 jetoane Scout & Show în 2 jucători).',
    },
  },
  splendor: {
    title: 'SPLENDOR',
    category: 'Construcție de Motor',
    vibe: 'Economie Crispă',
    shortDescription:
      'Adună jetoane de pietre prețioase ASCII pentru a cumpăra mine ce oferă reduceri permanente. Leagă-ți motorul de cărți valoroase și atrage Nobili Renascentiști într-o cursă spre 15 puncte.',
    guide: {
      overview:
        'Cheltuiește Smaralde, Safire, Rubine, Diamante, Onix și Aur (Joker) pentru a cumpăra Cărți de Dezvoltare I–III. Fiecare carte oferă o reducere permanentă la achizițiile viitoare — primul la 15 puncte declanșează runda finală.',
      howToPlay: [
        'În tura ta, alege 1 acțiune: Ia 3 jetoane de culori diferite, SAU ia 2 identice (dacă mai sunt 4+ în bancă).',
        'SAU Rezervă 1 carte de pe masă/pachet (primești +1 Aur Joker, max 3 rezervate).',
        'SAU Cumpără o carte folosind jetoanele tale + reducerile permanente ale cărților deja cumpărate.',
        'La final de tură, dacă reducerile tale îndeplinesc cerințele unui Nobil, acesta te vizitează automat (+3 VP)!',
      ],
      proTips: [
        'Concentrează-te pe 2–3 culori la început ca să poți cumpăra cărți de Nivel II aproape gratis pe parcurs.',
        'Rezervarea unei cărți dorite de adversar (și luarea unui Aur) este o mutare clasică de blocaj.',
      ],
      expansionsOrModes:
        'Toate cele 90 de cărți oficiale (Nivel 1–3), 10 Nobili și limită de 10 jetoane în mână.',
    },
  },
  cartographers: {
    title: 'CARTOGRAPHERS',
    category: 'Flip-and-Write',
    vibe: 'Puzzle Spațial',
    shortDescription:
      'Toți desenează simultan din același pachet de Explorare pe propria hartă ASCII 11×11. Rotește și pictează Păduri, Sate, Ferme și Râuri pentru decretele fiecărui anotimp — ferindu-te de monștrii vecinilor!',
    guide: {
      overview:
        'De-a lungul a 4 Anotimpuri (Primăvară, Vară, Toamnă, Iarnă), întoarce cărți cu forme poliomino și tipuri de teren. Așază-le inteligent pe grila 11×11 pentru a puncta cele două Decrete active ale sezonului.',
      howToPlay: [
        'Întoarce o carte de Explorare cu o formă (rotește [R] / oglindește [F] liber) și 1–2 opțiuni de teren.',
        'Toți jucătorii își plasează simultan forma pe pătratele libere ale propriei hărți 11×11.',
        'Cărțile de Ruine obligă următoarea formă să acopere un spațiu Ruină; Ambuscadele pun Monștri pe harta vecinului!',
        'La atingerea pragului de Timp al sezonului, se punctează cele două Decrete active + Monedele minus spațiile goale lângă Monștri.',
      ],
      proTips: [
        'Planifică din timp pentru sezoanele viitoare — Decretele B și C punctează Vara, C și D Toamna, D și A Iarna!',
        'Înconjoară Munții pe toate cele 4 laturi devreme pentru a primi Monede bonus în fiecare anotimp.',
      ],
      expansionsOrModes:
        'Mod Solo (1j) și Multiplayer Simultan (2–10j) cu toate cele 12 Decrete oficiale.',
    },
  },
  shadowchancellor: {
    title: 'SHADOW CHANCELLOR',
    category: 'Deducție Socială',
    vibe: 'Parlament Secret',
    shortDescription:
      'Reformiștii și Autocrații se înfruntă într-un Parlament secret pentru 5–10 jucători. Nominalizează Cancelari, votează secret JA/NEIN, promulgă legi și demască — sau alege — Cancelarul din Umbră.',
    guide: {
      overview:
        'Jucătorii primesc roluri secrete: Reformiști (majoritari) sau Autocrați (Conspiratori + 1 Shadow Chancellor). Reformiștii câștigă la 5 Legi Reformiste sau prin executarea Shadow Chancellor-ului; Autocrații câștigă la 6 Legi Autocrate sau alegerea Shadow Chancellor-ului după 3+ Legi Autocrate.',
      howToPlay: [
        'Președintele nominalizează un Cancelar eligibil (ultimul Cancelar este mereu blocat; ultimul Președinte este blocat la > 5 jucători în viață).',
        'Toți Senatorii votează simultan secret JA (DA) sau NEIN (NU). Cu peste 50% JA, guvernul trece; altfel crește Haosul Electoral (la 3/3 se promulgă automat prima lege din pachet!).',
        'Sesiunea Legislativă: Președintele trage 3 legi, aruncă 1 și pasează 2 Cancelarului, care aruncă 1 și promulgă 1.',
        'Legile Autocrate 1–5 deblochează Puteri Executive (Investigare Loialitate, Alegeri Speciale, Inspecție Pachet, Execuție) și Puterea de Veto la 5 Legi Autocrate.',
      ],
      proTips: [
        'La 5–6 jucători, Shadow Chancellor și Conspiratorul se cunosc; la 7–10 jucători, Shadow Chancellor joacă pe nevăzute!',
        'Urmărește voturile cu atenție după 3 Legi Autocrate — un singur JA greșit poate aduce victoria instantanee a Autocraților.',
      ],
      expansionsOrModes: 'Scalare completă 5–10 jucători (5–6j, 7–8j, 9–10j) + reguli de Veto și Haos.',
    },
  },
  signalintruder: {
    title: 'SIGNAL INTRUDER',
    category: 'Deducție Socială',
    vibe: 'Interogatoriu Spion',
    shortDescription:
      'Toți Agenții primesc aceeași locație secretă și un rol unic — cu excepția Intrusului, care nu știe nimic! Interoghează suspecții înainte ca ceasul să ajungă la 0:00 sau folosește Modul Ecran TV în sufragerie.',
    guide: {
      overview:
        'Pe parcursul a 1, 3 sau 5 runde cronometrate (5/8/10 min), Agenții încearcă să demaște Intrusul prin întrebări subtile, în timp ce Intrusul încearcă să deducă locația secretă din grila cu 30 de locații.',
      howToPlay: [
        'Fiecare Agent primește aceeași Locație secretă și un Rol unic; Intrusul nu primește nicio locație.',
        'Jucătorii își pun întrebări cu voce tare începând cu Primul Întrebător. Apasă pe locațiile din grilă pentru a le tăia.',
        'Apasă [!] ACUZĂ pentru a pune ceasul pe pauză și a vota unanim VINOVAT — sau Intrusul poate apăsa [🎯] GHICEȘTE LOCAȚIA oricând!',
        'Modul Opțional Ecran TV transformă ecranul Gazdei într-un afișaj public cu ceas mare, cod QR și cele 30 de locații, fără secrete.',
      ],
      proTips: [
        'Pune întrebări suficient de specifice încât să prinzi Intrusul, dar destul de vagi încât să nu îi dezvălui locația!',
        'Folosește butonul de ascundere a rolului pe telefon dacă jucați în aceeași cameră.',
      ],
      expansionsOrModes: '30 Locații Bilingve (EN & RO), 1–2 Intruși (7–10j) și Mod Opțional Ecran TV / Scenă.',
    },
  },
  whist: {
    title: 'WHIST ROMÂNESC',
    category: 'Joc de Levate',
    vibe: 'Pe Frunte & Serii',
    shortDescription:
      'Whist Românesc clasic pentru 3–6 jucători cu licitație exactă, atu obligatoriu, runde de 1 carte Pe frunte și premii/penalizări de +10/-10 la 5 mâini consecutive.',
    guide: {
      overview:
        'Licitează numărul exact de levate pe care le vei lua în fiecare mână (1 până la 8 cărți și înapoi). Licitația exactă aduce +5 + licitația; greșeala scade diferența. 5 reușite la rând aduc +10 Premiu!',
      howToPlay: [
        'Pachetul se adaptează la 8 cărți/jucător (24/32/40/48 cărți pentru 3/4/5/6j). O carte întoarsă stabilește Atu-ul la 1–7 cărți; la 8 cărți se joacă fără atu.',
        'Licitația merge în sensul acelor de ceasornic; Dealer-ul nu poate alege valoarea care face suma licitațiilor egală cu numărul de cărți.',
        'Ești obligat să dai la culoare; dacă nu ai, ești obligat să tai cu atu. Opțiuni pentru supratǎiere obligatorie și interzis 3 de 0 la rând.',
        'La mâinile de 1 carte Pe frunte, vezi cărțile tuturor adversarilor în timp ce cartea ta rămâne ascunsă până la joc!',
      ],
      proTips: [
        'Pe mâinile Pe frunte, verifică dacă adversarii au Ași sau Atu înainte să licitezi 1!',
        'Protejarea unei serii de 4 reușite pentru bonusul de +10 Premiu îți poate decide meciul.',
      ],
      expansionsOrModes: 'Programe (1–8–1, 8–1–8, Rapid), Mod 1 Carte (Pe frunte / Normal / Orb), Serii (+10/+5/Oprit), Supratǎiere obligatorie.',
    },
  },
};

export function getLocalizedGame(game, lang = 'en') {
  if (!game) return null;
  if (lang !== 'ro' || !RO_GAME_OVERLAYS[game.id]) return game;
  const ro = RO_GAME_OVERLAYS[game.id];
  return {
    ...game,
    ...ro,
    guide: {
      ...game.guide,
      ...ro.guide,
    },
  };
}
