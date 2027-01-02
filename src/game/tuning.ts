// Every number that controls how fast the game moves, in one place.
// Rates are per hour here (easier to think about); the game converts them.
// Change these to tune progression; the rules read them, never copy them.

export const TUNING = {
  // ---------- the start ----------
  /** Copper per hour the Chief scavenges personally. */
  chiefCopperPerHour: 660,
  /** Hoard worth that hatches the egg. */
  hatchWorth: 500,
  /** What a new game starts with, so the first digs can happen. */
  startStock: { wood: 60, stone: 60, greens: 200 },

  // ---------- rooms ----------
  /** Hours of full-capacity work a room's store holds. */
  storageHours: 24,
  /** Cubic paces each worker needs in a work room. */
  pacesPerWorker: 10,
  /** Cubic paces per bed in the den. */
  pacesPerBed: 5,
  /** Size every work room starts at: room for 3 workers... */
  roomStart: 30,
  /** ...except the moss fields, which start with room for 6, so food doesn't cap a new warren at a handful. */
  fieldsStart: 60,
  /** The den starts with 20 beds. */
  denStart: 100,
  /** The lair starts bigger: the dragon and its hoard live there. */
  lairStart: 100,
  /**
   * Work rooms (plan 2b; no cap since 9 Dec). The lair, den, lab and shaman
   * circle don't count. Each kind of room can be held once. A new room, or
   * swapping one for another kind, costs a refit and doesn't work for
   * `refitHours`. The first `start` work rooms are shallow; each one past
   * them is a step deeper, in harder stone: its fit-out costs `deepRefit`×
   * the one before and digging it costs `deepDig`× per step. Wide halls, the
   * dwarf masons and the long tunnel each take a step off.
   */
  slots: {
    start: 5,
    refit: { wood: 300, stone: 300 },
    refitHours: 1,
    deepRefit: 1.5,
    deepDig: 1.25,
  },
  /** The rooms that open later. "Up to" caps are reached at the size the plan names (15 cooks, 20 nurses, and so on). */
  newRooms: {
    /** Kobolds eat this much less per cook, up to the cap. */
    kitchen: { per: 0.02, cap: 0.3 },
    /** Arrivals faster by this much per nurse, up to the cap. */
    nursery: { per: 0.02, cap: 0.4 },
    /** The nursery opens once the warren reaches this many kobolds in a run: they start laying eggs of their own (T, 9 Dec). */
    clutchAt: 100,
    /** Every other subroom but the brood room opens once its parent fits this many workers (T, 9 Dec): below it, the spots it takes cost more than it gives. */
    subroomSpots: 100,
    /** Research faster by this much per scribe, up to the cap. */
    archive: { per: 0.03, cap: 0.3 },
    /** Hours a kobold spends in the training pit to be trained (trained kobolds fight at combat.trained). */
    trainHours: 24,
    /** Goods a trader buys an hour, and how many of the surplus good each one costs. */
    trade: { perHour: 30, ratio: 3 },
    /** The workshop faster by this much per smith, up to the cap (×2 at 10 smiths); gear takes this much less iron per smith, up to the cap. */
    forge: { per: 0.1, cap: 1, iron: 0.02, ironCap: 0.2 },
    /** Discoveries turn up this much more often per seer, up to the cap (+50% at 10). */
    scrying: { per: 0.05, cap: 0.5 },
    /** Raids come home this much sooner per quartermaster, up to the cap (25% at 10). */
    warCamp: { per: 0.025, cap: 0.25 },
  },

  // ---------- digging ----------
  /** Paces each spare kobold digs per hour, before costs. */
  digPacesPerHour: 3.3,
  /** Wood and stone per pace dug in a tiny room... */
  digCostBase: { wood: 1, stone: 1 },
  /** ...growing by this share... */
  digCostRise: 0.5,
  /** ...for every this many paces the room already has: cost = base × (1 + rise) ^ (size / step). */
  digCostStep: 100,
  /**
   * Work rooms (not the den or lair) dig as if they were this many paces
   * smaller. They start 10 paces bigger than they used to, so the space for
   * a 4th worker costs what the 3rd used to, and so on: 3 is the new 2.
   */
  workRoomDigOffset: 10,
  /** A room's first this many paces are easier to clear (not the den)... */
  easyDigPaces: 100,
  /** ...diggers clear them this many times as fast. Wood and stone per pace are unchanged. */
  easyDigMult: 2,

  // ---------- work ----------
  /** What one worker makes per hour at full pace. */
  perWorkerPerHour: { greens: 30, meat: 11, wood: 22, stone: 22, research: 1.3, explore: 1.1, shinies: 100 },
  /** Greens a herder's animals eat per hour. */
  pensGreensPerHerder: 15,

  // ---------- food ----------
  /** Greens each kobold eats per hour. A field kobold's 30 feed 3 kobolds. */
  greensPerKobold: 10,

  // ---------- kobolds arriving ----------
  /** Appeal from the egg or dragon simply being there. */
  baseAppeal: 10,
  /** Appeal per tenfold of hoard worth. */
  appealPerWorthDecade: 4,
  /** Appeal per cubic pace of dragon. */
  appealPerDragonPace: 0.05,
  /** Appeal per kind of oddity found. */
  appealPerOddity: 2,
  /** Seconds between arrivals = this ÷ appeal × crowd ÷ food. */
  secondsPerAppeal: 25_000,
  minArrivalSeconds: 60,
  /** Kobolds who come with the Chief at the start, idle for the player to place. */
  startKobolds: 3,
  /**
   * A small warren fills fast: below this many kobolds the wait is cut by
   * (kobolds ÷ this)², so the first few come every minute or two.
   */
  earlyKobolds: 16,
  /** At this many kobolds arrivals are half as fast... */
  crowdScale: 45,
  /** ...and crowding grows as (kobolds ÷ crowdScale) to this power. */
  crowdPower: 1.6,
  /**
   * Food in the formula: spare greens (made minus eaten). With none spare
   * nobody new comes; with this many kobolds' worth of eating spare or more
   * they come at full speed, and in between it scales evenly.
   */
  arrivalFoodKobolds: 2,

  // ---------- the dragon ----------
  /** Size when it hatches (cubic paces). */
  hatchSize: 10,
  /** Paces it grows per hour while happy. */
  growPerHour: 2,
  /** Meat it eats per hour: this × size ^ meatExponent (about 1 a pace, so the pens are a real job). */
  meatPerPace: 1,
  meatExponent: 1,
  /** Hoard it needs to keep growing: base × growth ^ ((size − hatchSize) ÷ step). */
  hoardNeedBase: 500,
  hoardNeedGrowth: 1.4,
  hoardNeedStep: 10,
  /** Adult: from this size the hoard it needs rises more gently (× adultNeedGrowth every hoardNeedStep)... */
  adultSize: 200,
  adultNeedGrowth: 1.08,
  /** ...and it grows this much slower, unless its meat is seasoned with metal (Spiced meat). */
  adultSlow: 0.25,
  /** Growth past Adult on each seasoning (in place of adultSlow). */
  seasonGrow: { copper: 1, silver: 1.25, gold: 1.5, platinum: 2 },
  /** Seasoning eats this share of the dragon's hoard need a day, in the chosen metal (by worth). */
  seasonCostPerDay: 0.02,
  /** Gem garnish (Jewelled feasts): gems it eats a day for each pace of its size (1 a day per 100 paces). */
  garnishPerPaceDay: 0.01,
  /** Eating this many of one kind of gem sets a jewel of that kind in its hide... */
  jewelEaten: 10,
  /** ...and each jewel adds this much shine for the run. */
  jewelShine: 0.02,
  /** With this many jewels in its hide the dragon is jewelled: gems are found this many times as often. */
  jewelledAt: 5,
  jewelledGems: 1.5,
  /** Gifts the line carries: each one's bonus at rank 1, 2 and 3, the most a line holds, and how many ranks pass down a run. */
  gifts: {
    slots: 3,
    inherit: 1,
    'magpie-eyed': [0.15, 0.3, 0.5],
    'silver-tongued': [0.1, 0.2, 0.3],
    'gold-hungry': [0.15, 0.3, 0.5],
    'platinum-throated': [0.05, 0.1, 0.15],
    'sharp-eyed': [0.15, 0.3, 0.5],
    /** Tough hides (the Forge dragon): raid losses cut by this... */
    'tough-hides': [0.15, 0.3, 0.45],
    /** ...and raid power up by this. */
    toughPower: [0.05, 0.1, 0.15],
  },
  /**
   * Adaptations (plan section 4): what a line picks up from where it has
   * lived. Earned by finishing a site's goal. A line holds `slots` and keeps
   * `inherit` rank a run, like gifts.
   */
  adaptations: {
    slots: 3,
    inherit: 1,
    /** Fire-hardened: seams mined faster by this... */
    'fire-hardened': [0.15, 0.3, 0.5],
    /** ...and their danger cut by this. */
    fireDanger: [0.15, 0.3, 0.45],
    /** Webbed feet: kobolds eat this much less... */
    'webbed-feet': [0.08, 0.16, 0.25],
    /** ...and colonies send home this much more. */
    webbedColonies: [0.1, 0.2, 0.3],
    /** Rune-marked: research this much faster. */
    'rune-marked': [0.1, 0.2, 0.3],
    /** Lava-blooded: digging and the workshop this many times as fast. */
    'lava-blooded': [1.15, 1.3, 1.5],
    /** Storm-born: raids come home this much sooner. */
    'storm-born': [0.15, 0.3, 0.45],
    /** Darksight: the Depths' dangers cut by this. */
    darksight: [0.1, 0.2, 0.3],
  },
  /** Sites (plan section 2): the rules that aren't room rates. The rooms carry the rest. */
  sites: {
    /** The fire vent: digging this much faster, seams this much more dangerous; the goal. */
    ventDig: 1.3,
    ventSeamDanger: 1.25,
    ventGoalSize: 250,
    /** The drowned bog: wood, exploring danger, colony sites; the goal. */
    bogWood: 1.5,
    bogExploreDanger: 1.3,
    bogColonySites: 2,
    bogGoalColonies: 2,
    /** The dwarf ruin: iron seams this much more common; the haunting doubles lab mishaps and spooks a kobold off about this often. */
    ruinIron: 3,
    ruinMishaps: 2,
    spookHours: 24,
    /** Locked sites need the line to carry their trait at this rank. */
    lockedRank: 2,
    /** The volcano: greens and meat on top of its rooms' rates (ash garden 18 × 15/18 = 15, ×0.5 the moss fields; lava grubs 16 × 1.375 = 22, ×2 the pens). */
    volcanoGreens: 15 / 18,
    volcanoMeat: 1.375,
    volcanoSeams: 1.5,
    volcanoSeamDanger: 2,
    /** A quake about this often, burying this many crowd kobolds. */
    quakeHours: 72,
    quakeKills: [1, 3] as [number, number],
    volcanoGoalSize: 300,
    /** The obsidian quarry turns up a quartz this often per worker-hour. */
    obsidianQuartz: 0.02,
    /** The sky peak: beds, arrivals, and raid trips (it reaches twice as far, so trips take half as long). */
    skyBeds: 0.5,
    skyArrivals: 1.5,
    skyTrips: 0.5,
    /** The eyrie: raids home this much sooner per worker, up to the cap. */
    eyrie: { per: 0.015, cap: 0.15 },
  },
  /** Ancient (the second evolution): the true form, from era 2, on its site. */
  ancientSize: 1_000,
  trueFormsFromEra: 2,
  trueForms: {
    sunShine: 1.2,
    /** The Forge dragon: gear is lost only this share of the times a geared kobold falls. */
    forgeGearLost: 0.5,
    jadeColonies: 1.25,
    mossGreens: 1.3,
    hoardLair: 1.2,
    /** The volcano's and the sky peak's. */
    magmaSeams: 1.25,
    emberDanger: 0.85,
    stormTrips: 0.75,
    cloudOddities: 1.25,
  },

  /** Elder (first evolution): the metal forms and what each does for the run. */
  elderSize: 600,
  forms: {
    /** Copper dragon: the Chief's perks this much stronger. */
    copperChief: 0.5,
    /** Silver dragon: refining this many times as fast. */
    silverRefine: 1.25,
    /** Gold dragon: appeal this much higher. */
    goldAppeal: 10,
  },
  /** It can fill at most this share of the lair. */
  lairShare: 0.8,

  // ---------- research ----------
  /** Dragon size (cubic paces) at which it teaches the scientific method. */
  researchSize: 16,
  /** Cost by tier: a project's research is its base × this for every tier past the first (tier = steps from the root)... */
  tierCostRise: 2.5,
  /** ...and its resources its base × this. What else is done doesn't matter. */
  tierResourceRise: 1.3,
  /** The deepest tier open with no keys to deep kobold knowledge; each key opens one more. */
  openTiers: 7,
  /** Lab mishaps: one per this many researcher-hours... */
  mishapHours: 40,
  /** ...and this share of them kill the researcher (named ones are only singed). */
  mishapDeathShare: 0.25,

  /** Work stories (every room with a seat): one per this many worker-hours there, naming a kobold while the seat is empty... */
  stories: {
    hours: 50,
    /** ...each giving this many hours of the room's work at once. */
    burstHours: 1,
  },

  // ---------- shamans ----------
  /** Hoard worth each shaman refines per hour (input). */
  shamanWorthPerHour: 1_000,
  /**
   * Pieces of each metal one shaman refines per hour, by the metal going in.
   * Copper's is the shaman's base rate (shamanWorthPerHour); higher steps are slower,
   * so better metals take longer to make.
   */
  refinePieces: { copper: 1_000, silver: 50, gold: 2.5 },
  /** How many of a metal make one of the next: worth goes up by 10 ÷ ratio. */
  refineRatio: 8,

  // ---------- expeditions and discoveries ----------
  /** Exploring points for a discovery in the first terror (the ring of land next to home)... */
  discoveryPoints: 3,
  /** ...this many times more a terror further out (T, 29 Dec: try 1.5 first, 1.8 if it's too fast)... */
  terrorRise: 1.5,
  /** ...and finds are this many times richer a terror out, so exploring points stay worth the same all run. */
  terrorGrowth: 1.5,
  /** Discoveries in the first terror. Later ones hide more, by their area: ×3, ×5, ×7... */
  terrorFinds: 4,
  /** How much more (or less) often a kind of find turns up, each terror further out. Kinds not here stay the same. */
  terrorOdds: { 'copper-seam': 0.8, 'platinum-seam': 1.15, 'gem-vein': 1.15 } as Record<string, number>,
  /** Guarded places: the secrets snooped out in each terror, taken by raids (plans/exploration.md). */
  guarded: {
    /** Every terror hides one; this is the chance of a second. */
    second: 0.5,
    /** The guards' strength in the first terror, and how many times stronger a terror further out. */
    power: 150,
    powerRise: 1.8,
    /** Hours there and back in the first terror, and how many more each one out. */
    hours: 1.5,
    hoursRise: 0.5,
    /** An artifact's worth in the first terror, about an average seam's. It rises as finds do (terrorGrowth). */
    artifactWorth: 20_000,
    /** Research points in the first terror's ruin (about 23 hours of one researcher). They rise as the guards do. */
    ruinResearch: 30,
    /** Chance a ruin also has an oddity. */
    ruinOddity: 0.4,
    /** A guarded vein is this many times richer than others in its terror. */
    veinRich: 3,
  },
  /** Most discoveries open at once. Each find is its own place (no merging since 9 Dec). */
  maxDiscoveries: 12,
  /**
   * A find holds at most this many kobold-hours of work at its own rate
   * (10 kobolds for 2 days); anything past that makes it richer, so it's
   * mined faster instead (balance list, 9 Dec).
   */
  findCapHours: 480,
  /** A supply cache brings home enough wood (or stone) to dig the lair this many paces bigger at its size now. */
  cachePaces: 20,
  /** Chance per exploring point of an oddity coming back. */
  oddityPerPoint: 0.04,
  /** A kit lowers a discovery's danger to this share. */
  kitDanger: 0.6,

  // ---------- named kobolds and elders ----------
  /** Hours a named kobold works their room before they can become its elder. */
  elderHours: 12,
  /** An elder's room works this much better from the start... */
  elderBase: 0.1,
  /** ...and this much more every elderPerkDays, this many times over. The den's elder stays where they started. */
  elderGrow: 0.05,
  elderSteps: 4,
  /** How often an elder's bonus grows, in days. The Chief also earns a perk on taking charge, then one this often... */
  elderPerkDays: 2,
  /** ...up to this many. */
  elderPerks: 4,
  /** The Chief earns perks on the elders' clock (elderPerkDays, elderPerks), picking one of this many each time. */
  chiefPerkChoices: 3,
  /** What each Chief's perk does. They're warren-wide, so they're kept small. */
  chiefPerk: {
    /** All work this much better. */
    rallying: 0.05,
    /** Raid loot this much more. */
    haggler: 0.1,
    /** Kobolds arrive this much faster. */
    bigTalker: 0.1,
    /** The Chief's own copper this many times over. */
    scavenger: 3,
    /** Appeal this much higher. */
    hoardProud: 5,
    /** Digging this much faster. */
    hardTaskmaster: 0.1,
  },
  /** While the crafting elder's or a warden's seat is empty, a crowd kobold asks for it about once per this many hours... */
  candidateHours: 4,
  /** ...and up to this many wait at once. */
  candidatesMax: 3,
  // ---------- colonies ----------
  colony: {
    /** Chance a discovery also turns up a colony site, once Wayfinding is done... */
    siteChance: 0.02,
    /** ...plus this much for every discovery since the last site (bad-luck protection)... */
    sitePity: 0.02,
    /** ...and each site already found makes the next this many times rarer. */
    siteRarity: 3,
    /** What founding the first colony costs. */
    cost: { kobolds: 30, wood: 1500, stone: 1500, greens: 1000 },
    /** Each colony founded makes the next cost this many times more. */
    costRise: 2,
    /** Kobolds a colony can grow to, before its site. */
    room: 80,
    /** Kobolds a colony gains per hour, before its site. */
    growPerHour: 1,
    /**
     * What one colony kobold sends home per hour, by focus: about a third of a
     * worker in the warren's own room (meat 4 against greens 10 is the pens'
     * 11 against the fields' 30), research points, and grown kobolds walking
     * home (an 80-kobold colony sends about 1.6 an hour). Iron comes with
     * copper where the site has it.
     */
    perKobold: { greens: 10, meat: 4, wood: 10, stone: 10, copper: 30, iron: 0.5, research: 0.4, kobolds: 0.02 },
    /** Share of a colony's kobolds on its primary focus; the rest work the secondary. */
    primaryShare: 0.75,
  },
  /** Elders' ways (ways.ts, plans/elders.md): what each does, and its catch. */
  ways: {
    /** Feast-thrower: a feast this often (hours) eats this share of the greens, then arrivals go this much faster for so many hours. */
    feastEvery: 24,
    feastGreens: 0.1,
    feastArrivals: 2,
    feastHours: 6,
    /** Bed-stacker: this many more beds, and all work this much slower. */
    stackBeds: 0.25,
    stackWork: 0.05,
    /** Composter: greens lost to a full store that grow the fields one pace, for each pace they already have... */
    compostGreens: 2,
    /** ...counting them as at least this big. */
    compostFrom: 50,
    /** Snack-giver: over this share of the greens store, all work goes this much faster and everyone eats this much more. */
    snackOver: 0.5,
    snackWork: 0.1,
    snackEat: 0.2,
    /** Fattener: the dragon eats this many times as much and grows this much faster. */
    fatMeat: 2,
    fatGrow: 0.25,
    /** Scrap-feeder: this much less meat, and no greens. */
    scrapMeat: 0.25,
    /** Giant-grower: after d days the mushroom holds d × this share of the grove's work in those days, growing for this long. */
    giantShare: 0.06,
    giantDays: 5,
    /** Listener: gems for each worker-hour in the quarry, and this much less stone. */
    listenGems: 0.01,
    listenStone: 0.15,
    /** Tracker: what they're told to look for turns up this many times as often. */
    trackWeight: 2,
    /** Wanderer: off this often (hours, counted from coming home) for this long, and how many gems a gem trip brings. */
    wanderEvery: 48,
    wanderHours: 24,
    wanderGems: 3,
    /** Mad one: this many times the mishaps; one that wouldn't have helped still does this share of the project. */
    madMishaps: 2,
    madPush: 0.02,
    /** Juggler: the second project goes at this share of the lab's speed. */
    juggleSpeed: 0.25,
    /** Gambler: hours a batch lasts, the chances it jumps or turns to soup, and what a jump is worth next to a plain batch. */
    gambleHours: 4,
    gambleJump: 0.25,
    gambleSoup: 0.1,
    gambleWorth: 1.5,
    /** Great chanter: a chant this often (hours), doing this much more than the same hours of plain chanting. */
    chantEvery: 24,
    chantMore: 0.25,
    /** Show-off: a treasure this often (hours), worth this share of the hoard (before shine), and at least this much. */
    showEvery: 72,
    showShare: 0.02,
    showMin: 500,
    /** Mender: the share of lost gear's iron saved. */
    mendIron: 0.5,
    /** Trader: a caravan this often (hours), carrying what the whole colony makes of one good in this many hours. */
    caravanEvery: 48,
    caravanHours: 12,
    /** Empire-builder: past its limit the colony grows at this share of its speed, up to this many times the limit, and sends this much less. */
    empireGrow: 0.25,
    empireMax: 3,
    empireSend: 0.2,
  },

  // ---------- crafting ----------
  /** The workshop (plans/crafting.md). */
  craft: {
    /** Maker-hours each piece takes. */
    hours: { kits: 2, iron: 3, mithril: 6, adamantite: 12 },
    /** What each piece costs. Nothing here uses hoard metals (T, 26 Dec). A mithril or adamantite set also uses up the lesser set it replaces. */
    cost: {
      kits: { iron: 10, wood: 5 },
      iron: { iron: 25, wood: 5 },
      mithril: { iron: 50, wood: 10 },
      adamantite: { iron: 100, wood: 10 },
    },
    /** Auto keeps this many kits, and a set of gear for each guard plus the biggest band sent raiding (at least this many). */
    autoKits: 10,
    autoGear: 10,
    /** The most of a line the player can ask to keep. */
    keepMax: 9900,
    /**
     * Hoard pieces, made when nothing else needs making (plans/crafting.md 2d).
     * Hoard metal is allowed here (T, 26 Dec), and about 100 worth a maker-hour
     * is where T starts it, to judge by playing (29 Dec).
     */
    art: {
      /** Maker-hours each takes. */
      hours: { portrait: 5, idol: 5, chalice: 5, metal: 5 },
      /** What each is worth on the hoard, before shine. */
      worth: { portrait: 500, idol: 500, chalice: 600, metal: 1_800 },
      cost: { portrait: { wood: 20 }, idol: { stone: 20 }, chalice: { iron: 5, stone: 10 } },
      /** Worth of one hoard metal in a metal piece, and the most of the hoard's worth that can be shut away like that. */
      metalWorth: 1_200,
      metalShare: 0.1,
    },
    /** The share of the iron store the makers leave alone, to start with, and the setting's steps. */
    reserveStart: 0.3,
    reserveStep: 0.1,
    /** A save from before the workshop: up to this many idle kobolds join its elder as makers. */
    oldSaveMakers: 2,
    /** Mending a damaged set takes this share of the work of making its grade new, and no materials. */
    mend: 0.25,
  },

  // ---------- the special metals ----------
  /**
   * Mithril and adamantite: a dust from raids, iron, and the dragon's fire
   * (plans/crafting.md 2b). Makers stack a pile, the dragon breathes on it,
   * and the makers beat the metal into gear.
   */
  alloys: {
    /** Degrees each needs. Its dust comes from surface places at least as strong as `from`, and from anywhere in the Depths. One fire heats a set for every `perPaces` of dragon. */
    metals: {
      mithril: { heat: 1_200, from: 'dwarf-hold', perPaces: 10 },
      adamantite: { heat: 2_100, from: 'walled-city', perPaces: 20 },
    },
    /** Beating this place teaches mithril, for good. */
    mithrilFrom: 'dwarf-hold',
    /** Heat = the dragon's size × its stage × the kiln × this. */
    degrees: 5,
    /** Heat by stage: × this from that size up. */
    stages: [
      { from: 0, heat: 1 },
      { from: 200, heat: 1.2 },
      { from: 600, heat: 1.5 },
      { from: 1_000, heat: 2 },
    ],
    /** This share of a set's work is stacking the pile; the rest is beating the metal. */
    stackShare: 1 / 3,
    /** Hours the dragon breathes on a pile. */
    fireHours: 1,
    /** Pinches of dust a won raid brings, sets a pinch makes, and pinches kept spare. */
    winPinches: 2,
    setsPerPinch: 10,
    sparePinches: 1,
    /** While dust is wanted, this share of the explorers' finds is a dust pocket: one pinch. */
    pocket: 0.1,
  },

  // ---------- raids ----------
  /** Size the dragon must reach before it can raid. */
  raidSize: 50,
  /**
   * Strength (plans/combat.md): (dragon might + band might) × raid boosts.
   * Dragon might = size + size² ÷ dragonSquare. A kobold's might = its kit ×
   * trained (if trained in the pit) × hardiness ^ the gift and adaptation
   * ranks its line holds.
   */
  combat: {
    dragonSquare: 250,
    kit: { none: 1, iron: 3, mithril: 8, adamantite: 20 },
    trained: 1.5,
    /** Kobolds ×this for each gift or adaptation rank the line holds. */
    hardiness: 1.04,
    /** Each fight rolls luck between 1 − luck and 1 + luck; margin = our strength ÷ theirs × luck. Win at 1 or more. */
    luck: 0.2,
    /** A win brings home lootAtEven of the loot at a margin of 1, all of it at 1 + (1 − lootAtEven) ÷ lootPerMargin. */
    lootAtEven: 0.5,
    lootPerMargin: 1,
    /** The dragon is hurt when a fight's margin is under this. */
    hurtBelow: 0.8,
    /** A lost fight kills this many times as many kobolds. */
    lostFightLoss: 1.5,
    /** Carrying home: weight a pace of dragon, a kobold, a kobold in kit. */
    dragonCarry: 40,
    koboldCarry: 100,
    kitCarry: 50,
    /** Weight of one coin (any metal), one gem and one iron. */
    weight: { coin: 1, gem: 0.2, iron: 2 },
    /**
     * Defence at home (plans/combat.md section 3): the dragon fights at
     * × (1 + hoardFury per tenfold of hoard worth) when home and not resting,
     * Watch guards at ×watch, idle kobolds at ×idle.
     */
    hoardFury: 0.1,
    watch: 2,
    idle: 1,
    /** Beaten at home: up to these shares of stores and of the hoard, all of it at a margin of homeLossFull or worse, less on a close loss. */
    homeStores: 0.2,
    homeHoard: 0.05,
    homeLossFull: 0.6,
    /** The dragonslayer crusade: × the king's castle × the era's danger (dangerPerEra ^ (era − 1)) × returnGrowth ^ times it came before. */
    crusade: { castle: 1.2, dangerPerEra: 1.15, returnGrowth: 1.5 },
  },
  /** Share of the kobolds who go that are lost at a margin of 1 (÷ margin² otherwise, up to 95%). */
  raidLossBase: 0.3,
  /** Kobolds with gear are lost at this share of the rate of those without. */
  gearLoss: 0.5,
  /**
   * After a fight, this share of the gear that came through (÷ margin², × combat.lostFightLoss
   * if it was lost, never over `most`) is damaged and sits out until the makers mend it.
   */
  gearDamage: { base: 0.3, most: 0.5 },
  /** Hours the dragon rests after a raid, and after a bad one (× how badly it was outmatched). */
  raidRestHours: 1,
  hurtRestHours: 6,
  /** Places grow with each win there this run, and the dragon flies faster as it grows. */
  raids: {
    /** Each win: loot × this... */
    lootGrowth: 1.25,
    /** ...up to this many times the starting loot... */
    lootCap: 20,
    /** ...and defenses × this. */
    defenseGrowth: 1.12,
    /** Trip time × (fromSize ÷ dragon size) ^ speedPower, never under minTrip of the base. */
    fromSize: 50,
    speedPower: 0.5,
    minTrip: 0.25,
    /** Hours before a place can be raided again: its base trip hours × this × rebuildGrowth ^ wins there. */
    rebuildPerTripHour: 2,
    rebuildGrowth: 1.12,
    /** A hidden place turns up once the warren's raid power (the dragon and the idle kobolds, with boosts) reaches this share of its strength. The farmstead, hamlet and village are known from the start. */
    findShare: 0.5,
  },

  // ---------- new runs: milestones, heirlooms and the Chieftain's legacy ----------
  legacy: {
    /**
     * Each new run opens by beating the next of these places. The first only
     * needs the win; from the second on, the dragon must also reach
     * runGateSize paces in that same run. Once all are passed (the platinum
     * egg), new runs stay open.
     */
    runGates: ['village', 'market-town', 'dwarf-hold', 'wizard-tower'],
    runGateSize: 200,
    /** Generations in an era: descending from the last one starts a new era. */
    generationsPerEra: 3,
    /** Joining lines (plan section 5): opens once any line reaches this era (with the hourglass), and a warren can have this many ancestors. */
    joinFromEra: 2,
    joinAncestors: 2,
    /** Past warrens the Line keeps (any can be an ancestor), and the stories an Archive keeps for each named kobold. */
    lineMax: 200,
    archiveStories: 3,
    /** Each heirloom's bonus at copper, silver, gold and platinum (index 0 = none). */
    egg: { shine: [1, 1.5, 2, 3, 5], raid: [1, 1.1, 1.2, 1.35, 1.5] },
    notebook: { research: [1, 1.15, 1.3, 1.5, 2], mishap: [1, 0.8, 0.6, 0.4, 0.2] },
    scale: { grow: [1, 1.25, 1.5, 1.75, 2], meat: [1, 0.9, 0.8, 0.7, 0.6] },
    hat: { beds: [1, 1.1, 1.2, 1.3, 1.4] },
    /** The old king's crown: every heirloom's bonus this much bigger. */
    crown: 0.1,
    /** Dragon sizes for the scale's milestones. */
    sizeMilestones: [300, 350, 400, 500],
    /** Times Hoard lore must be finished in one run for the notebook's last tier. */
    loreRounds: 5,
    /** Legacy points each milestone and challenge gives the first time. */
    milestonePoints: 10,
    challengePoints: 20,
    /** Nobody gets hurt: the lab works this carefully (research ×this). */
    cowardResearch: 0.5,
    /**
     * Cesrium at the end of a run: scale × (the biggest the hoard got this
     * run, worth before shine, ÷ per) ^ power. With a cube root, each tenfold
     * of hoard brings about 2.15 times the cesrium (T, 1 Jan).
     */
    cesrium: { scale: 10, per: 1_000_000, power: 1 / 3 },
    /** Each rank of a boost costs this many times the last. */
    rankRise: 1.6,
    /** Hoard lore: each round costs this many times the last. */
    loreRise: 1.5,
  },
  /** Chieftain's legacy boosts: what each rank does, what the first costs, and the most ranks (0 = no limit). */
  boosts: {
    band: { each: 3, cost: 10, max: 5 },
    stores: { each: 1_000, cost: 8, max: 5 },
    den: { each: 25, cost: 10, max: 4 },
    friend: { each: 0.2, cost: 15, max: 5 },
    lore: { each: 0.08, cost: 15, max: 10 },
    war: { each: 0.08, cost: 15, max: 0 },
    eye: { each: 0.04, cost: 25, max: 0 },
    /** Keepsake slots: one more special oddity can come along to each new warren. Each slot costs `rise` times the last. */
    keepsake: { each: 1, cost: 10, max: 5, rise: 2 },
    /** Snail burrow: the snails' cap goes up this much a rank. Shown once the wizard's jar of snails is found. */
    snails: { each: 4, cost: 10, max: 4 },
  },

  /** The shop of ages: research bought for every warren costs this much cesrium a tier of where it sits in the tree (T, 1 Jan: price by tier). */
  shop: { perTier: 5 },
  /** Kobold traits (B3): each layer first finished ever opens a level; price × rise a level paid for. */
  traits: {
    price: 20,
    rise: 1.5,
    scalesDeaths: 0.92,
    eyesExplore: 0.1,
    eyesLight: 0.9,
    clawsMight: 1.05,
    clawsDig: 0.05,
    backsCarry: 0.25,
    /** No mix cuts deaths or light needed by more than this. */
    cap: 0.75,
  },

  // ---------- keepsakes: special oddities that come along to the next warren ----------
  keepsakes: {
    /** An oddity's level goes up by 1 each time it comes along, up to this. */
    maxLevel: 5,
    /** Hours between the singing stone's worried hums while greens run short. */
    humHours: 12,
  },

  // ---------- the Kogoat ----------
  kogoat: {
    /** Everything this much better while it's on the shelf, plus this much more per evolution. */
    allBase: 0.02,
    allPer: 0.01,
    /** It takes this share of each metal, and of gems by worth, as they come in, until it has buried itself in that kind. */
    takeShare: 0.05,
    /** Hours between chronicle lines about what it took, at random in [min, max]. */
    takeHours: [24, 48] as [number, number],
    /** Kobold appeal per tenfold of its pile's worth (the hoard gives appealPerWorthDecade). */
    pileAppealPerWorthDecade: 2,
    /** If its pile doesn't fit in a new lair, the lair is dug out to fit it plus this many paces. */
    digExtra: 5,
    /** Pieces of a metal its pile needs to bury itself in (the secret), and worth of gems for the gem one. */
    buryPieces: 25_000,
    buryGems: 10_000,
    /** Hours it stays buried before it comes out changed. */
    buryHours: 24,
    /** Hours between moves to another room, at random in [min, max]. */
    wanderHours: [3, 8] as [number, number],
    /** The room it's in works this much better, plus this much more per evolution. */
    roomBonus: 0.1,
    roomBonusPer: 0.05,
    /** Hours between its strange chronicle lines, at random in [min, max]. */
    lineHours: [12, 36] as [number, number],
    /** Hours between each of its encounters, each on its own timer, at random in [min, max]. */
    encounterHours: [6, 12] as [number, number],
    /** Lost kobolds it brings home (the gold encounter), [min, max]. */
    lostKobolds: [2, 4] as [number, number],
    /** As the Kogoat of Ages, its pile is drawn as the Cesrium there is to spend: at least this much for each size (small, medium, large, huge). */
    cesriumPile: [1, 50, 250, 1_000],
  },

  // ---------- the snails: the wizard's experiment ----------
  snails: {
    /** Snails waiting in each new warren, once the jar is found. */
    start: 2,
    /** The most there can be, before Snail burrow ranks. */
    cap: 8,
    /** Every this many hours, one more snail for every `breedPer` snails, rounded up. */
    breedHours: 12,
    breedPer: 4,
    /** Hours between shuffles into the smallest rooms. */
    shuffleHours: 6,
    /** Paces each snail grows its room per hour, at the room's normal dig cost. Kobold dig boosts don't apply. */
    pacesPerHour: 1,
    /** The reserve: snails leave this share of storable wood and stone alone. The player sets it in steps of `reserveStep`, up to `reserveMax`; at 100% the snails are off and never dig. */
    reserveStart: 0.5,
    reserveStep: 0.1,
    reserveMax: 1,
    /** Hours between their chronicle lines, at random in [min, max]. */
    lineHours: [10, 30] as [number, number],
    /** Hours before "the snails have stopped" can be said again. */
    heldLineHours: 24,
    /** Chance of a line when the Kogoat stares them out of a room. */
    kogoatLineChance: 0.5,
  },

  // ---------- lore: the world's story, kept for good ----------
  lore: {
    /** The explorers' page that comes with this many map scraps in a run. */
    mapScraps: 5,
    /** The explorers' page that comes with this many odd skulls in a run. */
    oddSkulls: 5,
  },

  // ---------- the hoard's room in the lair ----------
  hoardSpace: {
    /** Pieces of any metal per cubic pace of lair (each metal is worth 10× the one before, so it packs 10× the worth). */
    piecesPerPace: 10_000,
    /** Gems per cubic pace. */
    gemsPerPace: 2_000,
  },

  // ---------- grand works (plan 6b) ----------
  works: {
    /**
     * A committed kobold eats this many times a kobold's greens until the
     * send-off, instead of its own food (T, 5 Dec): so each costs (upkeep - 1)
     * of a kobold's greens more than before it was committed.
     */
    upkeep: 1.5,
    /** Each work's needs: kobolds in all, and at least `warrens` warrens of its era committing `each` or more. */
    needs: {
      larder: { total: 120, warrens: 3, each: 30 },
      tunnel: { total: 120, warrens: 3, each: 30 },
      gate: { total: 300, warrens: 5, each: 50 },
    },
    /** The Deep gate: stone each committed kobold takes down with it. */
    gateStone: 50,
    /** The great larder: kobolds eat this much. */
    larderEat: 0.9,
    /** The long tunnel: exploring this much faster. */
    tunnelExplore: 1.25,
  },

  // ---------- the Depths (plan 6, step 6) ----------
  depths: {
    /** Nobody wanders in: a Depths warren starts with this many kobolds, and foundingPer more a layer down... */
    foundingBand: 30,
    foundingPer: 5,
    /** ...and moss fields dug big enough for 20 field workers, since the band can't live on the usual 6. */
    fieldsStart: 200,
    /** ...and each brood-keeper hatches one every this many hours, while food allows. */
    broodHours: 6,
    /** Every danger at depth 1, and how much more each layer below (a layer takes a run, so it grows gently: T, 26 Dec). */
    danger: 1.5,
    dangerRise: 1.08,
    /** Kobolds eat this much more each layer below the first. */
    eatRise: 1.04,
    /** Deep places are this much stronger (and richer) each layer below the first. */
    placeRise: 1.1,
    /** Greens down there: the moss grows badly without the sky's leftovers. */
    greens: 0.5,
    /** Legacy points ×(1 + this × the deepest depth reached in the run). */
    pointsPerDepth: 0.25,
    /** The layer goal: the stair found (this many exploring points on layer 1, × stairRise a layer), the source beaten, the founding band set aside. */
    stairPoints: 200,
    stairRise: 1.1,
    /** Moving down: loads × this (kobolds walk the stair several times); stores weigh this a unit (iron as in combat). */
    walkLoads: 2,
    storeWeight: 1,
    /** Share of kobolds lost on the stair, × the depth's danger ÷ the first depth's. */
    stairLoss: 0.02,
    /** Rich seams: discoveries hold ×(1 + seamsSize × depth) and are worked ×(1 + seamsSpeed × depth) as fast. */
    seamsSize: 0.25,
    seamsSpeed: 0.1,
    /** Each depth finished for the first time ever is a relic: every line's kobolds ×this in a fight. */
    relicMight: 1.05,
    /** The relic for finishing this depth (or any deeper one) teaches adamantite. */
    adamantiteDepth: 2,
    /** Depths in a band. */
    band: 3,
    /** Light (T's pick 2): lantern oil each worker in a work room burns an hour, and each herder renders from grub fat. */
    oilPerWorker: 0.1,
    oilPerHerder: 1,
    /** Oil the warren can keep. */
    oilCap: 2_000,
    /** Glowmoss: each field worker lights this many workers for free. */
    glowLights: 3,
    /** Short of oil, work rooms work at dark + (1 − dark) × the share lit. */
    dark: 0.5,
    /** Darksight: light needed cut by this. */
    darksightLight: [0.15, 0.3, 0.45],
    /** The sunless sea: without this many pumpers working, the other work rooms flood and work at `flooded`. */
    pumpers: 5,
    flooded: 0.75,
    /** The buried city: the brood room has this many times the den's usual space. */
    cityBrood: 2,
    /** The magma roots: oil burned ×this, and the heat forge's crafting ×this while worked. */
    magmaOil: 1.1,
    heatForge: 1.5,
    /** Moss terraces in the Depths: +this greens, only in lit fields. */
    mossLit: 0.25,
    /**
     * Deep places (PR 4): two a depth, a quick one and a big one, strength
     * quickPower / bigPower × the depth's danger; loot × the danger ÷ the
     * first depth's danger. Trip hours there and back.
     */
    quickPower: 250,
    bigPower: 600,
    quickHours: 1,
    bigHours: 3,
    /** A big place's loot × this of a quick one's. */
    bigLoot: 2.5,
    /** Noise: base + per100 a hundred kobolds + perDecade a tenfold of hoard worth above quietHoard + per10Diggers ten kobolds digging. */
    noise: { base: 0.5, per100: 0.25, perDecade: 0.1, quietHoard: 10_000, per10Diggers: 0.05 },
    /** Something comes up out of the dark about every raidEvery hours ÷ noise, at raidBase × the depth's danger × noise, heard warnHours ahead. */
    raidEvery: 24,
    raidBase: 300,
    warnHours: 1,
    /** Chance a won deep raid, or a deep raid beaten off at home, turns up a page of From below (the buried city's places always do). */
    loreChance: 0.25,
    /** A Watch at full strength (every spot in the room filled) loses this share of the stair's losses. */
    watchStair: 0.5,
    /** Weight of a kobold egg and of a set of giant-forged arms carried home. */
    eggWeight: 20,
    /** Eggs with no bed free are kept warm in the den, up to this many for each bed it has. */
    eggsPerBed: 0.25,
    armsWeight: 30,
  },

  // ---------- general ----------
  /** The longest absence credited, in hours. */
  offlineCapHours: 24,
  /**
   * A clock set back by up to this many minutes credits nothing until it catches up again.
   * Further back than that (a clock that had run fast, or a save from another computer),
   * the game starts counting from now instead of waiting.
   */
  clockBackMinutes: 10,
  /** Absences longer than this (seconds) show a "while you were away" card. */
  awayNoticeSeconds: 5 * 60,
};

export const HOUR = 3600;
