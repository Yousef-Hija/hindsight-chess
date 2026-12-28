import { describe, expect, it } from 'vitest';
import { DRILL_ENTRIES, ENDING_ENTRIES, find, openingEntries, PROBLEM_ENTRIES, THEME_ENTRIES } from '@/core/puzzles/search';

const themes = (q: string): string[] => find(THEME_ENTRIES, q).map((t) => t.id);
const drills = (q: string): string[] => find(DRILL_ENTRIES, q);
const endings = (q: string): string[] => find(ENDING_ENTRIES, q);
const problems = (q: string): string[] => find(PROBLEM_ENTRIES, q);

describe('the search of the puzzle page', () => {
  it.each([
    ['mate in 1', 'mateIn1'], ['Mate in 5', 'mateIn5'], ['play and win', 'crushing'], ['save the game', 'equality'], ['material-winning tactics', 'material'],
    ['forks', 'fork'], ['double attacks', 'fork'], ['pins', 'pin'], ['skewers', 'skewer'], ['discovered checks', 'discoveredCheck'], ['double check', 'doubleCheck'], ['deflection', 'deflection'], ['decoy', 'attraction'],
    ['removal of defender', 'capturingDefender'], ['remove defender', 'capturingDefender'], ['Zwischenzug', 'intermezzo'], ['in-between move', 'intermezzo'], ['in between', 'intermezzo'], ['intermezzo', 'intermezzo'],
    ['sacrifices', 'sacrifice'], ['queen sacrifice', 'queenSacrifice'], ['exchange sacrifice', 'exchangeSacrifice'], ['clearance sacrifice', 'clearance'], ['overloading', 'overloading'], ['interference', 'interference'],
    ['x-ray', 'xRayAttack'], ['xray', 'xRayAttack'], ['desperado', 'desperado'], ['trapped pieces', 'trappedPiece'], ['hanging pieces', 'hangingPiece'],
    ['back rank', 'backRankMate'], ['back-rank', 'backRankMate'], ['backrank', 'backRankMate'], ['corridor mates', 'corridorMate'], ['smothered', 'smotheredMate'], ['arabian', 'arabianMate'], ['anastasias mate', 'anastasiaMate'],
    ['anastasia', 'anastasiaMate'], ['boden', 'bodenMate'], ['epaulette', 'epauletteMate'], ['hook', 'hookMate'], ['opera', 'operaMate'], ['triangle', 'triangleMate'], ['two rooks', 'twoRooksMate'],
    ['two bishops', 'doubleBishopMate'], ['queen-and-rook', 'queenRookMate'], ['mating nets', 'matingNet'], ['vukovic', 'vukovicMate'],
    ['opening traps', 'openingTrap'], ['f7', 'attackingF2F7'], ['king hunts', 'kingHunt'], ['castled king', 'kingsideAttack'], ['middle game', 'middlegame'],
    ['pawn races', 'pawnRace'], ['opposition', 'opposition'], ['passed pawns', 'advancedPawn'], ['zugzwang', 'zugzwang'], ['rook ending', 'rookEndgame'], ['bishop endings', 'bishopEndgame'], ['knight ending', 'knightEndgame'],
    ['queen endings', 'queenEndgame'], ['pawn ending', 'pawnEndgame'],
    ['promotion', 'promotion'], ['underpromotion', 'underPromotion'], ['castling', 'castling'], ['en passant', 'enPassant'], ['perpetual check', 'perpetual'], ['repetition', 'perpetual'], ['stalemate', 'stalemate'],
  ])('leads with the theme for "%s"', (query, id) => expect(themes(query)[0]).toBe(id));

  it('finds the ways to train', () => {
    expect(drills('puzzle rush')).toEqual(['sprint', 'survival']);
    expect(drills('timed sprints')).toEqual(['sprint']);
    expect(drills('streak')).toEqual(['survival']);
    expect(drills('puzzle battles')).toEqual(['battle']);
    expect(drills('daily puzzle')).toEqual(['daily']);
    expect(drills('custom mixes')).toEqual(['mixes']);
    expect(drills('my mistakes')).toEqual(['mistakes']);
  });

  it('finds endings and studies', () => {
    expect(endings('lucena')).toEqual(['lucena']);
    expect(endings('endgame studies')).toEqual(expect.arrayContaining(['reti', 'saavedra', 'lasker']));
    expect(endings('réti')).toContain('reti');
    // The rook endings come before the mates that have a rook in them.
    expect(endings('rook ending').slice(0, 3)).toEqual(['lucena', 'philidor', 'short-side']);
    expect(endings('rook ending')).toContain('two-rooks');
    expect(endings('bishop and knight')[0]).toBe('bishop-knight');
    expect(endings('win or draw')).toContain('win-or-draw');
  });

  it('finds composed problems', () => {
    expect(problems('directmate')).toEqual(['mate2', 'mate3', 'mate4']);
    expect(problems('helpmates')[0]).toBe('help');
    expect(problems('helpmate')[0]).toBe('help');
    expect(problems('selfmate')[0]).toBe('self');
    expect(problems('reflexmate')).toEqual(['reflex']);
    expect(problems('seriesmover')).toEqual(['series']);
    expect(problems('proof games')).toEqual(['proof']);
    expect(problems('fairy')).toEqual(['pieces', 'boards', 'rules']);
    expect(problems('grasshopper')).toEqual(['pieces']);
    expect(problems('circe')).toEqual(['rules']);
    expect(problems('cylinder')).toContain('boards');
  });

  it('finds openings without their accents, and in both spellings', () => {
    const list = openingEntries(['Sicilian Defense', 'Grünfeld Defense', 'Queen\'s Gambit', 'Réti Opening']);
    expect(find(list, 'sicilian defence')).toEqual(['Sicilian Defense']);
    expect(find(list, 'grunfeld')).toEqual(['Grünfeld Defense']);
    expect(find(list, 'queens gambit')).toEqual(['Queen\'s Gambit']);
    expect(find(list, 'gambit queen')).toEqual(['Queen\'s Gambit']);
    expect(find(list, 'reti')).toEqual(['Réti Opening']);
  });

  it('puts names before descriptions, and finds nothing for nonsense', () => {
    const all = themes('mate');
    expect(all.indexOf('mateIn1')).toBeLessThan(all.indexOf('matingNet') < 0 ? Infinity : all.indexOf('matingNet'));
    expect(themes('sacrifice').slice(0, 3)).toEqual(['sacrifice', 'queenSacrifice', 'exchangeSacrifice']);
    expect(themes('xyzzy')).toEqual([]);
    expect(themes('  ')).toEqual([]);
    expect(themes('fork xyzzy')).toEqual([]);
    expect(themes('puzzles').length).toBe(0);
  });
});
