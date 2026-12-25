import { ACHIEVEMENTS } from './achievements';
import { BOND_LINES } from './bondLines';
import { TEAM_LINES } from './teamLines';
import { ENCOUNTER_PROMPTS } from './encounterPrompts';
import { DECOR } from './decor';
import { DISHES } from './dishes';
import { FEARS } from './fears';
import { FESTIVALS } from './festivals';
import { FOODS } from './foods';
import { GAMES } from './games';
import { GOALS } from './goals';
import { HABITS } from './habits';
import { HATS } from './hats';
import { KITCHEN_GAMES } from './kitchen';
import { PLACES } from './places';
import { QUIRKS } from './quirks';
import { RECIPES } from './recipes';
import { SPECIES } from './species';
import { SPAR_EVENTS } from './spar';
import { SPEECH_STYLES } from './speech';
import { TRAITS } from './traits';
import { TRINKETS } from './trinkets';
import { SEASONS } from './seasons';

export { PALETTE } from './palette';
export { ROLE_ORDER, ROLE_KEY_RGB } from './roles';
export type { Role } from './roles';
export { SPECIES, getSpecies } from './species';
export type { FormDef, PatternDef, SpeciesDef } from './species';
export { RECIPES, findRecipe, isHybrid } from './recipes';
export type { RecipeDef } from './recipes';
export { TRAITS } from './traits';
export type { NeedKey, TraitDef } from './traits';
export { FOODS, BASIC_FOOD_ID, CLASSIC_FOOD_IDS, CLASSIC_FOODS } from './foods';
export type { FoodDef } from './foods';
export { GAMES, EXTRA_GAMES, PLAY_GAMES, GAME_INFO, gameKeyOf, SNACK_FACES } from './games';
export type { SimpleDef, GameKey, GameInfo } from './games';
export { GOALS, getGoal } from './goals';
export type { GoalDef, GoalEvent, GoalGroup } from './goals';
export { BOND_LINES } from './bondLines';
export { ENCOUNTER_PROMPTS, getEncounterPrompt } from './encounterPrompts';
export type { EncounterPromptDef } from './encounterPrompts';
export type { BondLineDef } from './bondLines';
export { TEAM_LINES } from './teamLines';
export type { TeamLineDef } from './teamLines';
export { DISHES, getDish, CLASSIC_DISH_IDS, CLASSIC_DISHES } from './dishes';
export type { DishDef } from './dishes';
export { KITCHEN_GAMES, KITCHEN_TUNING, GATHER_DROPS } from './kitchen';
export type { KitchenGameKey, GatherKey } from './kitchen';
export { FEARS } from './fears';
export { QUIRKS } from './quirks';
export { HABITS } from './habits';
export { HATS, getHat } from './hats';
export type { HatDef, HatSpot } from './hats';
export { DECOR, YARD_SLOTS, getDecor, decorOfPlace, decorOfSeason, isStarterDecor } from './decor';
export type { DecorDef, DecorSpot, DecorSource, DecorPlacement } from './decor';
export { ACHIEVEMENTS, getAchievement } from './achievements';
export type { AchievementDef, AchievementGroup, AchievementMetric } from './achievements';
export { FESTIVALS, FESTIVAL_CYCLE, FESTIVAL_EPOCH_WEEK, getFestival } from './festivals';
export type { FestivalDef, FestivalStep } from './festivals';
export { SEASONS, getSeason, seasonOfFood, seasonOfTrinket } from './seasons';
export type { SeasonDef, SeasonKey } from './seasons';
export type { HabitDef, HabitKey } from './habits';
export { SPEECH_STYLES } from './speech';
export type { SpeechKey, SpeechStyleDef } from './speech';
export { NAME_SUGGESTIONS } from './names';
export { TUNING, DRIFT_TRAITS, PLACE_TUNING, EXP_TRAIT_EFFECTS, GAME_TUNING, SNACK_RULES, HOP_RULES, MATCH_RULES, DANCE_RULES, VISITORS_RULES, COPY_RULES, BOP_RULES, BERRY_RULES, POND_RULES, FORAGE_RULES, STACK_RULES, PLAY_TRAIT_EFFECTS, STIR_RULES, TELL_TUNING } from './tuning';
export type { DriftKind, PlaceTuning, ExpTraitEffect, GameTuning, PlayTraitEffect } from './tuning';
export { PLACES, HIDEOUT_PLACE_IDS, ORCHARD_PLACE_ID, getPlace } from './places';
export type { PlaceDef, PlaceKey } from './places';
export { TRINKETS } from './trinkets';
export { TRINKET_PERKS, getTrinketPerk } from './trinketPerks';
export type { TrinketEffect, TrinketPerkDef } from './trinketPerks';
export type { TrinketDef } from './trinkets';
export { ENCOUNTERS, ASIDES, FEAR_LINES, FIND_LINES, HOME_LINES, SEARCH_LINES, FOUND_LINES, NOTE_LINES, SEASON_FIND_LINE, STAT_KEYS, fillStory, DECOR_FIND_LINE, withArticle } from './stories';
export type { EncounterDef, StatKey } from './stories';
export { LEAGUE } from './league';
export { LEAGUE_TIER_NAMES, BASE_SPECIES } from './leagueTiers';
export type { LeagueOpponent } from './league';
export { SPAR_EVENTS, SPAR_PLAN_LEANS, SPAR_TRAIT_EFFECTS, SPAR_TUNING } from './spar';
export type { SparEventDef, SparTraitEffect } from './spar';

/** Every append-only table, keyed by table name. Forms and patterns are keyed per species. */
export const CONTENT_TABLES: Record<string, readonly { id: number; key: string }[]> = {
  species: SPECIES,
  traits: TRAITS,
  foods: FOODS,
  games: GAMES,
  fears: FEARS,
  habits: HABITS,
  speechStyles: SPEECH_STYLES,
  quirks: QUIRKS,
  sparEvents: SPAR_EVENTS,
  places: PLACES,
  trinkets: TRINKETS,
  recipes: RECIPES,
  dishes: DISHES,
  kitchenGames: KITCHEN_GAMES,
  bondLines: BOND_LINES,
  teamLines: TEAM_LINES,
  encounterPrompts: ENCOUNTER_PROMPTS,
  goals: GOALS,
  hats: HATS,
  decor: DECOR,
  achievements: ACHIEVEMENTS,
  festivals: FESTIVALS,
  seasons: SEASONS,
  ...Object.fromEntries(SPECIES.map((s) => [`forms.${s.key}`, s.forms])),
  ...Object.fromEntries(SPECIES.map((s) => [`patterns.${s.key}`, s.patterns])),
};
export { KEEPER_SKINS, KEEPER_HAIRSTYLES, KEEPER_HAIR_COLORS, KEEPER_SHIRTS } from './keeper';
export type { KeeperOption } from './keeper';
export { GARDEN_BEDS, FORAGE_SPOTS, ORCHARD_TREES, TREE_YIELD, TREE_REGROW_MS, ORCHARD_DROPS, GARDEN_RIPEN_MS, GARDEN_YIELD, FORAGE_REGROW_MS, FORAGE_YIELD, POND_DIP_MS, POND_WINDOW_MS, POND_WINDOW_SLOW_MS } from './world';
