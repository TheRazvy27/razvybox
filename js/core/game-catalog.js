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
    artId: 'hub-art-dsa',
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
    pickId: 'hub-soon-wavelength',
    artId: 'hub-art-wavelength',
    title: 'WAVELENGTH',
    status: 'coming_soon',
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
    pickId: 'hub-soon-incangold',
    artId: 'hub-art-incangold',
    title: 'INCAN GOLD',
    status: 'coming_soon',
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
    pickId: 'hub-soon-hanabi',
    artId: 'hub-art-hanabi',
    title: 'HANABI',
    status: 'coming_soon',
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
    pickId: 'hub-soon-scout',
    artId: 'hub-art-scout',
    title: 'SCOUT',
    status: 'coming_soon',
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
    pickId: 'hub-soon-splendor',
    artId: 'hub-soon-splendor',
    title: 'SPLENDOR',
    status: 'coming_soon',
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
    pickId: 'hub-soon-cartographers',
    artId: 'hub-soon-cartographers',
    title: 'CARTOGRAPHERS',
    status: 'coming_soon',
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
];

export function getGameById(id) {
  return GAME_CATALOG.find((g) => g.id === id) || null;
}
