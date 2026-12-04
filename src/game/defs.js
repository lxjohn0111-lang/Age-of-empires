// Game data: units, buildings, technologies, ages, factions, decrees.
// All names, factions and numbers are original to Banners of the Realm.

export const RES = ['food', 'wood', 'gold', 'stone'];
export const RES_NAMES = { food: 'Food', wood: 'Wood', gold: 'Gold', stone: 'Stone' };

export const AGES = [
  { name: 'Age of Hearth', numeral: 'I', desc: 'A humble village around a single hearth.' },
  { name: 'Age of Banners', numeral: 'II', desc: 'Lords raise banners and professional soldiers.' },
  { name: 'Age of Keeps', numeral: 'III', desc: 'Stone keeps, armored knights and siege engines.' },
  { name: 'Age of Crowns', numeral: 'IV', desc: 'Kingdoms crowned in glory. Wonders rise.' },
];

export const PLAYER_COLORS = [
  { name: 'Blue', hex: '#2d6fe0', dark: '#163a7a' },
  { name: 'Red', hex: '#d2352b', dark: '#6e1611' },
  { name: 'Gold', hex: '#e8b62c', dark: '#7a5a0c' },
  { name: 'Green', hex: '#37a142', dark: '#174d1c' },
  { name: 'Purple', hex: '#8a45c9', dark: '#43205f' },
  { name: 'Orange', hex: '#ec7a22', dark: '#7a3b0c' },
];

// classes: villager infantry cavalry ranged siege heavy light animal
export const UNITS = {
  villager: {
    name: 'Villager', icon: 'villager', desc: 'Gathers resources, constructs and repairs buildings. Hunts with a short bow.',
    cost: { food: 50 }, time: 12, pop: 1, age: 0, hp: 50, speed: 2.7, radius: 0.32, sight: 8, height: 1.15,
    attack: { kind: 'melee', dmg: 3, range: 0.45, cd: 1.6 }, armor: { melee: 0, ranged: 0 }, siege: 3,
    classes: ['villager', 'infantry', 'light'], model: 'villager',
  },
  scout: {
    name: 'Scout', icon: 'scout', desc: 'Swift rider with wide sight. Herds sheep and harasses hunters.',
    cost: { food: 80 }, time: 16, pop: 1, age: 0, hp: 110, speed: 4.7, radius: 0.5, sight: 13, height: 1.7,
    attack: { kind: 'melee', dmg: 3, range: 0.5, cd: 1.4, bonus: { animal: 10, siege: 8 } }, armor: { melee: 0, ranged: 3 }, siege: 2,
    classes: ['cavalry', 'light'], model: 'scout',
  },
  spearman: {
    name: 'Spearman', icon: 'spearman', desc: 'Cheap infantry with a long spear. Strong against cavalry.',
    cost: { food: 60, wood: 20 }, time: 13, pop: 1, age: 0, hp: 85, speed: 2.55, radius: 0.33, sight: 8, height: 1.2,
    attack: { kind: 'melee', dmg: 7, range: 0.7, cd: 1.6, bonus: { cavalry: 15 } }, armor: { melee: 1, ranged: 1 }, siege: 4,
    classes: ['infantry', 'light'], model: 'spearman', counters: 'Cavalry', weakTo: 'Archers, Men-at-Arms',
  },
  archer: {
    name: 'Archer', icon: 'archer', desc: 'Ranged infantry. Shreds lightly armored foot soldiers.',
    cost: { food: 30, wood: 50 }, time: 13, pop: 1, age: 0, hp: 65, speed: 2.6, radius: 0.32, sight: 9, height: 1.15,
    attack: { kind: 'ranged', dmg: 5, range: 7, cd: 1.7, bonus: { light: 3 }, proj: 'arrow' }, armor: { melee: 0, ranged: 0 }, siege: 1,
    classes: ['infantry', 'ranged', 'light'], model: 'archer', counters: 'Spearmen', weakTo: 'Horsemen, Men-at-Arms',
  },
  manAtArms: {
    name: 'Man-at-Arms', icon: 'manAtArms', desc: 'Heavily armored swordsman. Shrugs off arrows.',
    cost: { food: 100, gold: 20 }, time: 17, pop: 1, age: 1, hp: 150, speed: 2.25, radius: 0.36, sight: 8, height: 1.22,
    attack: { kind: 'melee', dmg: 9, range: 0.5, cd: 1.35 }, armor: { melee: 3, ranged: 4 }, siege: 5,
    classes: ['infantry', 'heavy'], model: 'manAtArms', counters: 'Archers, Spearmen', weakTo: 'Crossbowmen, Knights',
  },
  horseman: {
    name: 'Horseman', icon: 'horseman', desc: 'Fast light cavalry. Runs down archers and siege engines.',
    cost: { food: 100, wood: 20 }, time: 17, pop: 1, age: 1, hp: 130, speed: 4.1, radius: 0.55, sight: 9, height: 1.8,
    attack: { kind: 'melee', dmg: 9, range: 0.55, cd: 1.6, bonus: { ranged: 10, siege: 12 } }, armor: { melee: 0, ranged: 3 }, siege: 3,
    classes: ['cavalry', 'light'], model: 'horseman', counters: 'Archers, Siege', weakTo: 'Spearmen',
  },
  crossbowman: {
    name: 'Crossbowman', icon: 'crossbowman', desc: 'Armor-piercing bolts. Deadly against heavy units.',
    cost: { food: 80, gold: 40 }, time: 17, pop: 1, age: 2, hp: 85, speed: 2.5, radius: 0.33, sight: 9, height: 1.18,
    attack: { kind: 'ranged', dmg: 11, range: 6.5, cd: 2.1, bonus: { heavy: 12 }, proj: 'bolt' }, armor: { melee: 0, ranged: 1 }, siege: 1,
    classes: ['infantry', 'ranged', 'light'], model: 'crossbowman', counters: 'Knights, Men-at-Arms', weakTo: 'Horsemen',
  },
  knight: {
    name: 'Knight', icon: 'knight', desc: 'Armored lancer on a barded charger. Devastating shock cavalry.',
    cost: { food: 140, gold: 100 }, time: 21, pop: 2, age: 2, hp: 240, speed: 3.7, radius: 0.6, sight: 9, height: 1.95,
    attack: { kind: 'melee', dmg: 21, range: 0.6, cd: 1.6 }, armor: { melee: 4, ranged: 4 }, siege: 6,
    classes: ['cavalry', 'heavy'], model: 'knight', counters: 'Archers, Infantry', weakTo: 'Spearmen, Crossbowmen',
  },
  royalGuard: {
    name: 'Royal Guard', icon: 'royalGuard', desc: 'Elite plate-armored champions of the crown.',
    cost: { food: 120, gold: 90 }, time: 21, pop: 1, age: 3, hp: 230, speed: 2.35, radius: 0.37, sight: 9, height: 1.3,
    attack: { kind: 'melee', dmg: 17, range: 0.6, cd: 1.3, bonus: { cavalry: 6 } }, armor: { melee: 5, ranged: 5 }, siege: 7,
    classes: ['infantry', 'heavy'], model: 'royalGuard', counters: 'Everything on foot', weakTo: 'Crossbowmen',
  },
  ram: {
    name: 'Battering Ram', icon: 'ram', desc: 'Covered ram that smashes buildings. Immune to arrows. Attacks buildings only.',
    cost: { wood: 220 }, time: 24, pop: 3, age: 1, hp: 380, speed: 1.9, radius: 0.85, sight: 6, height: 1.6,
    attack: { kind: 'melee', dmg: 0, range: 0.6, cd: 2.8 }, armor: { melee: 1, ranged: 40 }, siege: 160, buildingsOnly: true,
    classes: ['siege'], model: 'ram', counters: 'Buildings', weakTo: 'Melee units',
  },
  mangonel: {
    name: 'Mangonel', icon: 'mangonel', desc: 'Hurls boulders that crush clumped units. Area damage.',
    cost: { wood: 350, gold: 200 }, time: 28, pop: 3, age: 2, hp: 190, speed: 1.6, radius: 0.85, sight: 10, height: 1.6,
    attack: { kind: 'ranged', dmg: 28, range: 9.5, minRange: 2.5, cd: 5, splash: 1.8, proj: 'stone', bonus: { ranged: 12 } }, armor: { melee: 0, ranged: 8 }, siege: 60,
    classes: ['siege'], model: 'mangonel', counters: 'Massed archers', weakTo: 'Cavalry',
  },
  trebuchet: {
    name: 'Trebuchet', icon: 'trebuchet', desc: 'Colossal counterweight engine. Outranges every tower. Attacks buildings only.',
    cost: { wood: 500, gold: 350 }, time: 34, pop: 4, age: 3, hp: 240, speed: 1.3, radius: 1.0, sight: 12, height: 2.4,
    attack: { kind: 'ranged', dmg: 0, range: 17, minRange: 4, cd: 9, proj: 'boulder' }, armor: { melee: 0, ranged: 12 }, siege: 340, buildingsOnly: true,
    classes: ['siege'], model: 'trebuchet', counters: 'Keeps & Wonders', weakTo: 'Everything up close',
  },
  // ---- faction unique units ----
  warbow: {
    name: 'Warbow Yeoman', icon: 'warbow', desc: 'Unique: longbowman with outstanding range.',
    cost: { food: 40, wood: 50 }, time: 14, pop: 1, age: 1, hp: 75, speed: 2.6, radius: 0.32, sight: 11, height: 1.18,
    attack: { kind: 'ranged', dmg: 7, range: 9, cd: 1.7, bonus: { light: 4 }, proj: 'arrow' }, armor: { melee: 0, ranged: 1 }, siege: 1,
    classes: ['infantry', 'ranged', 'light'], model: 'warbow', unique: true,
  },
  paladin: {
    name: 'Sun Paladin', icon: 'paladin', desc: 'Unique: gilded heavy cavalry that heals slowly out of combat.',
    cost: { food: 150, gold: 110 }, time: 22, pop: 2, age: 2, hp: 290, speed: 3.6, radius: 0.6, sight: 9, height: 2.0,
    attack: { kind: 'melee', dmg: 22, range: 0.6, cd: 1.6 }, armor: { melee: 5, ranged: 5 }, siege: 6, regen: 1.5,
    classes: ['cavalry', 'heavy'], model: 'paladin', unique: true,
  },
  halberdier: {
    name: 'Iron Halberdier', icon: 'halberdier', desc: 'Unique: armored polearm infantry. Crushes cavalry.',
    cost: { food: 70, wood: 30 }, time: 14, pop: 1, age: 1, hp: 120, speed: 2.4, radius: 0.34, sight: 8, height: 1.25,
    attack: { kind: 'melee', dmg: 10, range: 0.75, cd: 1.6, bonus: { cavalry: 24 } }, armor: { melee: 2, ranged: 2 }, siege: 6,
    classes: ['infantry', 'light'], model: 'halberdier', unique: true,
  },
  horseArcher: {
    name: 'Steppe Rider', icon: 'horseArcher', desc: 'Unique: mounted archer that shoots on the move.',
    cost: { food: 80, wood: 60 }, time: 17, pop: 1, age: 1, hp: 110, speed: 4.2, radius: 0.55, sight: 10, height: 1.8,
    attack: { kind: 'ranged', dmg: 6, range: 6.5, cd: 1.8, bonus: { light: 2 }, proj: 'arrow' }, armor: { melee: 0, ranged: 2 }, siege: 1,
    classes: ['cavalry', 'ranged', 'light'], model: 'horseArcher', unique: true,
  },
  // ---- animals (Gaia) ----
  sheep: { name: 'Sheep', hp: 8, speed: 1.4, radius: 0.35, sight: 5, height: 0.8, food: 120, animal: true, herdable: true, classes: ['animal'], model: 'sheep', attack: null, armor: { melee: 0, ranged: 0 } },
  deer: { name: 'Deer', hp: 14, speed: 4.4, radius: 0.4, sight: 7, height: 1.2, food: 150, animal: true, flee: true, classes: ['animal'], model: 'deer', attack: null, armor: { melee: 0, ranged: 0 } },
  boar: { name: 'Wild Boar', hp: 140, speed: 3.2, radius: 0.5, sight: 6, height: 0.9, food: 380, animal: true, defensive: true, classes: ['animal'], model: 'boar', attack: { kind: 'melee', dmg: 6, range: 0.5, cd: 1.5 }, armor: { melee: 1, ranged: 1 } },
  wolf: { name: 'Wolf', hp: 60, speed: 4.3, radius: 0.42, sight: 7, height: 0.85, food: 0, animal: true, hostile: true, classes: ['animal'], model: 'wolf', attack: { kind: 'melee', dmg: 5, range: 0.5, cd: 1.3 }, armor: { melee: 0, ranged: 1 } },
};

export const BUILDINGS = {
  townCenter: {
    name: 'Town Center', icon: 'townCenter', desc: 'Heart of your realm. Trains villagers, advances ages and fires arrows. A Landmark: lose all Landmarks and you are defeated.',
    size: 5, hp: 2600, cost: { wood: 400, stone: 300, gold: 100 }, time: 140, age: 0, pop: 10, sight: 11,
    dropoff: ['food', 'wood', 'gold', 'stone'], trains: ['villager'], research: ['age2', 'age3', 'age4', 'wheelbarrow', 'townWatch'],
    attack: { dmg: 6, range: 8.5, cd: 2.0, arrows: 1 }, landmark: true, garrison: 15, model: 'townCenter', category: 'eco',
  },
  house: { name: 'House', icon: 'house', desc: 'Provides +10 population.', size: 2, hp: 450, cost: { wood: 50 }, time: 15, age: 0, pop: 10, sight: 4, model: 'house', category: 'eco' },
  mill: {
    name: 'Mill', icon: 'mill', desc: 'Drop-off for food. Researches farming technologies.', size: 3, hp: 700, cost: { wood: 50 }, time: 18, age: 0, sight: 5,
    dropoff: ['food'], research: ['horticulture', 'survival', 'cropRotation'], model: 'mill', category: 'eco',
  },
  lumberCamp: {
    name: 'Lumber Camp', icon: 'lumberCamp', desc: 'Drop-off for wood. Researches forestry technologies.', size: 3, hp: 700, cost: { wood: 50 }, time: 18, age: 0, sight: 5,
    dropoff: ['wood'], research: ['doubleAxe', 'sawmill'], model: 'lumberCamp', category: 'eco',
  },
  miningCamp: {
    name: 'Mining Camp', icon: 'miningCamp', desc: 'Drop-off for gold and stone. Researches mining technologies.', size: 3, hp: 700, cost: { wood: 50 }, time: 18, age: 0, sight: 5,
    dropoff: ['gold', 'stone'], research: ['goldPick', 'shaftMining'], model: 'miningCamp', category: 'eco',
  },
  farm: { name: 'Farm', icon: 'farm', desc: 'Endless source of food. Worked by one villager.', size: 4, hp: 300, cost: { wood: 75 }, time: 12, age: 0, sight: 2, walkable: true, isFarm: true, model: 'farm', category: 'eco' },
  barracks: { name: 'Barracks', icon: 'barracks', desc: 'Trains infantry.', size: 4, hp: 1500, cost: { wood: 150 }, time: 30, age: 0, sight: 6, trains: ['spearman', 'manAtArms', 'royalGuard'], research: ['conscription'], model: 'barracks', category: 'mil' },
  archeryRange: { name: 'Archery Range', icon: 'archeryRange', desc: 'Trains archers and crossbowmen.', size: 4, hp: 1500, cost: { wood: 150 }, time: 30, age: 0, sight: 6, trains: ['archer', 'crossbowman'], research: ['fletching2'], model: 'archeryRange', category: 'mil' },
  stable: { name: 'Stable', icon: 'stable', desc: 'Trains cavalry.', size: 4, hp: 1500, cost: { wood: 150 }, time: 30, age: 1, sight: 6, trains: ['scout', 'horseman', 'knight'], research: ['husbandry'], model: 'stable', category: 'mil' },
  blacksmith: { name: 'Blacksmith', icon: 'blacksmith', desc: 'Forges weapon and armor upgrades.', size: 3, hp: 1200, cost: { wood: 150 }, time: 28, age: 1, sight: 5, research: ['forgedBlades', 'fletching', 'chainmail', 'temperedSteel', 'bodkin', 'plateArmor'], model: 'blacksmith', category: 'mil' },
  siegeWorkshop: { name: 'Siege Workshop', icon: 'siegeWorkshop', desc: 'Builds siege engines.', size: 4, hp: 1500, cost: { wood: 200 }, time: 35, age: 1, sight: 6, trains: ['ram', 'mangonel', 'trebuchet'], model: 'siegeWorkshop', category: 'mil' },
  market: { name: 'Market', icon: 'market', desc: 'Trade resources for gold. Prices shift with every deal.', size: 4, hp: 1500, cost: { wood: 150 }, time: 30, age: 1, sight: 6, market: true, model: 'market', category: 'eco' },
  tower: {
    name: 'Watch Tower', icon: 'tower', desc: 'Stone tower that shoots arrows at enemies.', size: 2, hp: 1300, cost: { wood: 100, stone: 125 }, time: 40, age: 1, sight: 11,
    attack: { dmg: 7, range: 9, cd: 1.8, arrows: 1 }, garrison: 5, model: 'tower', category: 'mil',
  },
  keep: {
    name: 'Keep', icon: 'keep', desc: 'Mighty fortress. Fires volleys, trains any soldier. A Landmark.', size: 5, hp: 4800, cost: { stone: 650, wood: 250 }, time: 110, age: 2, sight: 12,
    attack: { dmg: 8, range: 9.5, cd: 1.6, arrows: 3 }, trains: ['spearman', 'archer', 'manAtArms', 'horseman', 'crossbowman', 'knight'], research: ['arrowslits', 'masonry'],
    landmark: true, garrison: 15, model: 'keep', category: 'mil',
  },
  wonder: {
    name: 'Cathedral Wonder', icon: 'wonder', desc: 'A wonder of the age. Keep it standing for 4 minutes to claim victory.', size: 7, hp: 9000, cost: { wood: 1200, gold: 1200, stone: 1200 }, time: 240, age: 3, sight: 10,
    landmark: true, wonder: true, model: 'wonder', category: 'eco',
  },
};

export const ECO_BUILD = ['house', 'mill', 'lumberCamp', 'miningCamp', 'farm', 'market', 'townCenter', 'wonder'];
export const MIL_BUILD = ['barracks', 'archeryRange', 'stable', 'blacksmith', 'siegeWorkshop', 'tower', 'keep'];

// Technologies. apply(player) mutates player.mods.
export const TECHS = {
  age2: { name: 'Advance: Age of Banners', icon: 'age2', desc: 'Unlocks Men-at-Arms, Horsemen, Stables, Blacksmiths, Towers, Markets and siege rams.', cost: { food: 400, gold: 150 }, time: 50, age: 0, ageUp: 1 },
  age3: { name: 'Advance: Age of Keeps', icon: 'age3', desc: 'Unlocks Knights, Crossbowmen, Mangonels and Keeps.', cost: { food: 1000, gold: 550 }, time: 75, age: 1, ageUp: 2 },
  age4: { name: 'Advance: Age of Crowns', icon: 'age4', desc: 'Unlocks Royal Guards, Trebuchets and the Cathedral Wonder.', cost: { food: 1800, gold: 1100 }, time: 95, age: 2, ageUp: 3 },
  wheelbarrow: { name: 'Wheelbarrow', icon: 'wheelbarrow', desc: 'Villagers carry +5 resources and move 10% faster.', cost: { food: 150, wood: 50 }, time: 25, age: 0, apply: p => { p.mods.carry += 5; p.mods.villagerSpeed *= 1.1; } },
  townWatch: { name: 'Town Watch', icon: 'townWatch', desc: 'All buildings gain +3 sight.', cost: { food: 75 }, time: 20, age: 0, apply: p => { p.mods.buildingSight += 3; } },
  horticulture: { name: 'Horticulture', icon: 'horticulture', desc: '+15% berry and farm gather rate.', cost: { food: 100, wood: 50 }, time: 25, age: 0, apply: p => { p.mods.gather.berry *= 1.15; p.mods.gather.farm *= 1.15; } },
  survival: { name: 'Hunting Lore', icon: 'survival', desc: '+25% hunting gather rate.', cost: { food: 75, wood: 50 }, time: 20, age: 0, apply: p => { p.mods.gather.hunt *= 1.25; } },
  cropRotation: { name: 'Crop Rotation', icon: 'cropRotation', desc: '+25% farm gather rate.', cost: { food: 250, wood: 150 }, time: 40, age: 1, apply: p => { p.mods.gather.farm *= 1.25; } },
  doubleAxe: { name: 'Double Broadaxe', icon: 'doubleAxe', desc: '+15% wood gather rate.', cost: { food: 50, wood: 100 }, time: 25, age: 0, apply: p => { p.mods.gather.wood *= 1.15; } },
  sawmill: { name: 'Water Sawmill', icon: 'sawmill', desc: '+20% wood gather rate.', cost: { food: 150, wood: 250 }, time: 40, age: 1, apply: p => { p.mods.gather.wood *= 1.2; } },
  goldPick: { name: 'Specialized Pick', icon: 'goldPick', desc: '+15% gold and stone gather rate.', cost: { food: 75, wood: 125 }, time: 25, age: 0, apply: p => { p.mods.gather.gold *= 1.15; p.mods.gather.stone *= 1.15; } },
  shaftMining: { name: 'Shaft Mining', icon: 'shaftMining', desc: '+20% gold and stone gather rate.', cost: { food: 200, wood: 250 }, time: 40, age: 1, apply: p => { p.mods.gather.gold *= 1.2; p.mods.gather.stone *= 1.2; } },
  forgedBlades: { name: 'Forged Blades', icon: 'forgedBlades', desc: '+2 melee attack for soldiers.', cost: { food: 100, gold: 50 }, time: 30, age: 1, apply: p => { p.mods.meleeAtk += 2; } },
  fletching: { name: 'Fletching', icon: 'fletching', desc: '+1 ranged attack and +0.5 range for archers.', cost: { food: 100, wood: 50 }, time: 30, age: 1, apply: p => { p.mods.rangedAtk += 1; p.mods.range += 0.5; } },
  chainmail: { name: 'Chainmail', icon: 'chainmail', desc: '+1 melee and ranged armor for soldiers.', cost: { food: 100, gold: 75 }, time: 30, age: 1, apply: p => { p.mods.meleeArmor += 1; p.mods.rangedArmor += 1; } },
  temperedSteel: { name: 'Tempered Steel', icon: 'temperedSteel', desc: '+2 melee attack for soldiers.', cost: { food: 250, gold: 150 }, time: 45, age: 2, apply: p => { p.mods.meleeAtk += 2; } },
  bodkin: { name: 'Bodkin Points', icon: 'bodkin', desc: '+2 ranged attack.', cost: { food: 250, wood: 150 }, time: 45, age: 2, apply: p => { p.mods.rangedAtk += 2; } },
  plateArmor: { name: 'Plate Armor', icon: 'plateArmor', desc: '+2 melee and ranged armor for soldiers.', cost: { food: 250, gold: 200 }, time: 45, age: 2, apply: p => { p.mods.meleeArmor += 2; p.mods.rangedArmor += 2; } },
  conscription: { name: 'Conscription', icon: 'conscription', desc: 'Military units train 25% faster.', cost: { food: 200, gold: 100 }, time: 35, age: 2, apply: p => { p.mods.trainSpeed *= 1.25; } },
  fletching2: { name: 'Steady Aim', icon: 'steadyAim', desc: 'Ranged units gain +15% hit points.', cost: { food: 150, wood: 100 }, time: 30, age: 1, apply: p => { p.mods.rangedHp *= 1.15; } },
  husbandry: { name: 'Husbandry', icon: 'husbandry', desc: 'Cavalry move 10% faster.', cost: { food: 150, gold: 50 }, time: 30, age: 1, apply: p => { p.mods.cavSpeed *= 1.1; } },
  arrowslits: { name: 'Arrowslits', icon: 'arrowslits', desc: 'Towers, Keeps and Town Centers deal +4 damage.', cost: { wood: 200, stone: 150 }, time: 40, age: 2, apply: p => { p.mods.towerDmg += 4; } },
  masonry: { name: 'Masonry', icon: 'masonry', desc: 'Buildings gain +30% hit points.', cost: { wood: 150, stone: 150 }, time: 40, age: 2, apply: p => { p.mods.buildingHp *= 1.3; } },
};

export const FACTIONS = {
  aldmoor: {
    name: 'Crown of Aldmoor', motto: 'The longbow holds the line.', unlock: 1,
    bonus: ['Farms cost 30% less wood', 'Unique: Warbow Yeoman replaces Archer (longer range)', 'Town Center fires +1 arrow'],
    replace: { archer: 'warbow' }, apply: p => { p.mods.farmDiscount = 0.7; p.mods.tcArrows += 1; },
    sigil: 'lion', colors: ['#2d4f8f', '#d8b445'],
  },
  sunDominion: {
    name: 'Sun Dominion', motto: 'Gilded lances, burning noon.', unlock: 3,
    bonus: ['Cavalry costs 15% less', 'Unique: Sun Paladin replaces Knight (self-heals)', 'Shrines generate +50% gold'],
    replace: { knight: 'paladin' }, apply: p => { p.mods.cavDiscount = 0.85; p.mods.shrineGold *= 1.5; },
    sigil: 'sun', colors: ['#c9a227', '#f4ecd2'],
  },
  ironMarch: {
    name: 'Iron March', motto: 'Stone walls, iron will.', unlock: 5,
    bonus: ['Villagers build 30% faster', 'Infantry +10% hit points', 'Unique: Iron Halberdier replaces Spearman'],
    replace: { spearman: 'halberdier' }, apply: p => { p.mods.buildSpeed *= 1.3; p.mods.infHp *= 1.1; },
    sigil: 'tower', colors: ['#4a4f57', '#b83a2e'],
  },
  jadeSteppe: {
    name: 'Jade Steppe Horde', motto: 'The wind rides with us.', unlock: 7,
    bonus: ['Cavalry +12% speed', 'Hunting +30% faster', 'Unique: Steppe Rider (horse archer) at the Stable'],
    extra: { stable: 'horseArcher' }, apply: p => { p.mods.cavSpeed *= 1.12; p.mods.gather.hunt *= 1.3; },
    sigil: 'horse', colors: ['#2f7d63', '#e0d6a8'],
  },
};

// Royal Decrees: choose one of two bonuses each time you advance an age.
export const DECREES = {
  1: [
    { id: 'harvest', name: 'Golden Harvest', desc: '+20% food gather rate.', apply: p => { p.mods.gather.berry *= 1.2; p.mods.gather.farm *= 1.2; p.mods.gather.hunt *= 1.2; } },
    { id: 'muster', name: 'Call to Arms', desc: 'Military units train 20% faster.', apply: p => { p.mods.trainSpeed *= 1.2; } },
  ],
  2: [
    { id: 'treasury', name: 'Royal Treasury', desc: '+25% gold and stone gather rate.', apply: p => { p.mods.gather.gold *= 1.25; p.mods.gather.stone *= 1.25; } },
    { id: 'steel', name: 'Hardened Steel', desc: '+1 melee attack, +1 armor for all soldiers.', apply: p => { p.mods.meleeAtk += 1; p.mods.meleeArmor += 1; p.mods.rangedArmor += 1; } },
  ],
  3: [
    { id: 'glory', name: 'Age of Glory', desc: 'All units +15% hit points.', apply: p => { p.mods.allHp *= 1.15; } },
    { id: 'artisans', name: 'Master Artisans', desc: 'All gather rates +15%.', apply: p => { for (const k in p.mods.gather) p.mods.gather[k] *= 1.15; } },
  ],
};

export const GATHER_RATES = { berry: 0.95, hunt: 1.15, farm: 0.78, sheep: 1.1, wood: 0.9, gold: 0.85, stone: 0.8 };

export const DIFFICULTIES = {
  easy: { name: 'Squire', gather: 0.75, villagerTarget: 22, attackDelay: 600, waveBase: 6, waveGrow: 3, thinkRate: 1.6, apm: 0.6 },
  normal: { name: 'Knight', gather: 0.95, villagerTarget: 38, attackDelay: 420, waveBase: 9, waveGrow: 4, thinkRate: 1.0, apm: 1 },
  hard: { name: 'Warlord', gather: 1.12, villagerTarget: 55, attackDelay: 300, waveBase: 12, waveGrow: 5, thinkRate: 0.7, apm: 1.4 },
  brutal: { name: 'Conqueror', gather: 1.35, villagerTarget: 70, attackDelay: 240, waveBase: 15, waveGrow: 6, thinkRate: 0.5, apm: 2 },
};

export const MAP_TYPES = {
  heartlands: { name: 'Heartlands', desc: 'Rolling green hills with scattered woods.', unlock: 1 },
  lakeside: { name: 'Mirror Lake', desc: 'A great lake splits the land.', unlock: 1 },
  rivers: { name: 'Twin Fords', desc: 'A winding river crossed by shallow fords.', unlock: 2 },
  blackwood: { name: 'Blackwood', desc: 'Dense ancient forests and narrow clearings.', unlock: 4 },
  highlands: { name: 'Golden Highlands', desc: 'Open hills rich in gold and stone.', unlock: 6 },
};

export const RANKS = ['Peasant', 'Squire', 'Man-at-Arms', 'Sergeant', 'Knight', 'Banneret', 'Baron', 'Viscount', 'Count', 'Marquis', 'Duke', 'Prince', 'King', 'High King', 'Emperor'];
export function rankFor(level) { return RANKS[Math.min(RANKS.length - 1, Math.floor((level - 1) / 2))]; }
export function xpForLevel(level) { return Math.round(400 + (level - 1) * 260 + Math.pow(level - 1, 1.6) * 40); }

// Conquest campaign: regions of the realm of Valdoria
export const CAMPAIGN = [
  { id: 'c1', name: 'Hollowbrook', x: 0.16, y: 0.72, map: 'heartlands', difficulty: 'easy', enemies: 1, story: 'Bandit-lords raid the farms of Hollowbrook. Drive them out and raise your first banner.' },
  { id: 'c2', name: 'Ashford Vale', x: 0.27, y: 0.55, map: 'rivers', difficulty: 'easy', enemies: 1, story: 'Hold the fords of Ashford before the river lords unite.' },
  { id: 'c3', name: 'Mirrormere', x: 0.2, y: 0.33, map: 'lakeside', difficulty: 'normal', enemies: 1, story: 'The lake-keep of Mirrormere guards the western trade road.' },
  { id: 'c4', name: 'Thornwick', x: 0.38, y: 0.4, map: 'blackwood', difficulty: 'normal', enemies: 1, enemyAge: 1, story: 'In the Blackwood, the Thornwick clan has already raised its banners. Strike fast.' },
  { id: 'c5', name: 'Duncrag Pass', x: 0.45, y: 0.62, map: 'highlands', difficulty: 'normal', enemies: 2, story: 'Two highland earls guard the gold of Duncrag. Defeat them both.' },
  { id: 'c6', name: 'Saltmarsh', x: 0.56, y: 0.78, map: 'lakeside', difficulty: 'hard', enemies: 1, story: 'The Saltmarsh baron hires veteran mercenaries. Expect a hard fight.' },
  { id: 'c7', name: 'Greywatch', x: 0.6, y: 0.47, map: 'heartlands', difficulty: 'hard', enemies: 1, enemyAge: 1, story: 'Greywatch never fell to siege. Bring rams. Bring many.' },
  { id: 'c8', name: 'Ravenmoor', x: 0.7, y: 0.28, map: 'blackwood', difficulty: 'hard', enemies: 2, story: 'Ravenmoor\'s twin lords strike from the dark forest.' },
  { id: 'c9', name: 'Kingsreach', x: 0.79, y: 0.58, map: 'rivers', difficulty: 'brutal', enemies: 2, story: 'The usurper\'s generals hold the river crossings to the capital.' },
  { id: 'c10', name: 'Crown of Valdoria', x: 0.86, y: 0.3, map: 'highlands', difficulty: 'brutal', enemies: 3, story: 'The final war. Three usurper kings stand between you and the crown.' },
];

export const ACHIEVEMENTS = [
  { id: 'firstWin', name: 'First Blood of Spring', desc: 'Win your first battle.' },
  { id: 'age4', name: 'Crowned in Glory', desc: 'Reach the Age of Crowns.' },
  { id: 'wonder', name: 'Wonder of the World', desc: 'Win by Wonder.' },
  { id: 'shrines', name: 'Keeper of the Shrines', desc: 'Win by holding all Shrines.' },
  { id: 'army50', name: 'Grand Host', desc: 'Command 50 military units at once.' },
  { id: 'vill60', name: 'Thriving Realm', desc: 'Have 60 villagers at once.' },
  { id: 'kills100', name: 'Hundred Fallen', desc: 'Defeat 100 enemy units in one battle.' },
  { id: 'fast', name: 'Lightning Campaign', desc: 'Win a battle in under 15 minutes.' },
  { id: 'hard', name: 'Warlord Slayer', desc: 'Defeat a Warlord (Hard) opponent.' },
  { id: 'brutal', name: 'Conqueror of Conquerors', desc: 'Defeat a Conqueror (Brutal) opponent.' },
  { id: 'campaign', name: 'King of Valdoria', desc: 'Complete the Conquest of Valdoria.' },
  { id: 'gather10k', name: 'Golden Granary', desc: 'Gather 10,000 resources in one battle.' },
  { id: 'trebuchet', name: 'Siege Master', desc: 'Destroy a Keep or Town Center with a Trebuchet.' },
  { id: 'sheep', name: 'Good Shepherd', desc: 'Herd 8 sheep in one battle.' },
  { id: 'nolosses', name: 'Untouchable', desc: 'Win without losing a Town Center.' },
];
