"""
Solves every problem a second time, with code that shares nothing with the app: for the usual rules it asks the python-chess library
(pip install chess), and for fairy problems it has slow and simple rules of its own, written from their definitions. Proof games are
counted a move at a time, where the composer goes through them one by one.

    python3 scripts/problems/check.py problems.jsonl [part/parts]

Every line is a problem with fen, kind, n, goal, twist and its solution: the key, or all moves when both sides help.
Prints the problems whose solution is wrong or not the only one, and leaves with an error if there are any.
"""
import json
import sys

import chess

# ---- the usual rules, by python-chess -----------------------------------------------------------------------


class Usual:
    def __init__(self, fen):
        self.b = chess.Board(fen)

    def moves(self):
        return list(self.b.legal_moves)

    def push(self, m):
        self.b.push(m)

    def pop(self):
        self.b.pop()

    def null(self):
        """The same side moves again."""
        self.b.push(chess.Move.null())

    def name(self, m):
        return m.uci()

    def check(self):
        return self.b.is_check()

    def key(self):
        b = self.b
        return (b.pawns, b.knights, b.bishops, b.rooks, b.queens, b.kings, b.occupied_co[0], b.turn, b.ep_square)

    def mate(self):
        return self.b.is_check() and not any(self.b.generate_legal_moves())

    def stale(self):
        return not self.b.is_check() and not any(self.b.generate_legal_moves())


# ---- fairy rules, on a dictionary of squares ------------------------------------------------------------------

ORTHO = [(0, 1), (1, 0), (0, -1), (-1, 0)]
DIAG = [(1, 1), (1, -1), (-1, 1), (-1, -1)]


def spin(a, b):
    return sorted({(x, y) for p, q in ((a, b), (b, a)) for x in (p, -p) for y in (q, -q)})


LEAPS = {"n": spin(1, 2), "k": ORTHO + DIAG, "l": spin(1, 3), "z": spin(2, 3), "m": spin(1, 2), "c": spin(1, 2), "a": spin(1, 2)}
RIDES = {"r": ORTHO, "b": DIAG, "q": ORTHO + DIAG, "h": spin(1, 2), "m": ORTHO + DIAG, "c": ORTHO, "a": DIAG}


class Fairy:
    """Pieces are letters, capital for White. A position is (squares, turn, en passant square)."""

    def __init__(self, fen, twist):
        rows, turn = fen.split()[:2]
        rows = rows.split("/")
        self.twist = twist or {}
        self.h = len(rows)
        self.w = sum(int(c) if c.isdigit() else 1 for c in rows[0])
        at = {}
        for i, row in enumerate(rows):
            x = 0
            for c in row:
                if c.isdigit():
                    x += int(c)
                else:
                    at[(x, self.h - 1 - i)] = c
                    x += 1
        self.at, self.turn, self.ep = at, turn, None
        self.past = []
        self.extra = sorted({c.lower() for c in at.values()} & set("ghmcalz"))

    def step(self, sq, d):
        x, y = sq[0] + d[0], sq[1] + d[1]
        if self.twist.get("cylinder"):
            x %= self.w
        return (x, y) if 0 <= x < self.w and 0 <= y < self.h else None

    def white(self, c):
        return c.isupper()

    def same_field(self, a, b):
        return self.twist.get("grid") and (a[0] // 2, a[1] // 2) == (b[0] // 2, b[1] // 2)

    def reach(self, sq, at):
        """Squares a piece attacks, before special rules. Pawns: only their captures."""
        c = at[sq]
        kind = c.lower()
        out = set()
        if kind == "p":
            dy = 1 if self.white(c) else -1
            for dx in (-1, 1):
                t = self.step(sq, (dx, dy))
                if t:
                    out.add(t)
        elif kind == "g":
            for d in ORTHO + DIAG:
                t = self.step(sq, d)
                n = 0
                while t and t != sq and t not in at and n < 20:
                    t = self.step(t, d)
                    n += 1
                if t and t != sq and t in at:
                    t = self.step(t, d)
                    if t and t != sq:
                        out.add(t)
        else:
            for d in LEAPS.get(kind, []):
                t = self.step(sq, d)
                if t and t != sq:
                    out.add(t)
            for d in RIDES.get(kind, []):
                t = self.step(sq, d)
                while t and t != sq:
                    out.add(t)
                    if t in at:
                        break
                    t = self.step(t, d)
        return {t for t in out if not self.same_field(sq, t)}

    def frozen(self, sq, at):
        if not self.twist.get("madrasi") or at[sq].lower() == "k":
            return False
        twin = at[sq].swapcase()
        return any(sq in self.reach(s, at) for s, c in at.items() if c == twin)

    def in_check(self, side, at):
        king = next((s for s, c in at.items() if c == ("K" if side == "w" else "k")), None)
        if king is None:
            return False
        return any(king in self.reach(s, at) and not self.frozen(s, at) for s, c in at.items() if self.white(c) != (side == "w"))

    def home(self, c, sq):
        """Where a captured piece comes back in Circe."""
        kind, low = c.lower(), 0 if self.white(c) else self.h - 1
        if kind == "p":
            return (sq[0], 1 if self.white(c) else self.h - 2)
        if kind == "q":
            return (3, low)
        if kind in "rbn":
            for x in {"r": (0, 7), "b": (2, 5), "n": (1, 6)}[kind]:
                if (x + low) % 2 == (sq[0] + sq[1]) % 2:
                    return (x, low)
        return (sq[0], self.h - 1 - low)

    def after(self, m):
        a, b, promo = m
        at = dict(self.at)
        c = at.pop(a)
        taken, where = at.pop(b, None), b
        ep = None
        if c.lower() == "p":
            if b == self.ep and taken is None and a[0] != b[0]:
                where = (b[0], a[1])
                taken = at.pop(where)
            if abs(a[1] - b[1]) == 2:
                ep = (a[0], (a[1] + b[1]) // 2)
        if promo:
            c = promo.upper() if self.white(c) else promo
        if taken and self.twist.get("andernach") and c.lower() != "k":
            c = c.swapcase()
        at[b] = c
        if taken and self.twist.get("circe"):
            home = self.home(taken, where)
            if home not in at:
                at[home] = taken
        return at, ep

    def moves(self):
        out = []
        for sq, c in list(self.at.items()):
            if self.white(c) != (self.turn == "w") or self.frozen(sq, self.at):
                continue
            goes = []
            for t in self.reach(sq, self.at):
                there = self.at.get(t)
                if there and self.white(there) != self.white(c):
                    goes.append(t)
                elif not there and (c.lower() != "p" or t == self.ep):
                    goes.append(t)
            if c.lower() == "p":
                dy = 1 if self.white(c) else -1
                one = self.step(sq, (0, dy))
                if one and one not in self.at:
                    if not self.same_field(sq, one):
                        goes.append(one)
                    two = self.step(one, (0, dy))
                    if self.h == 8 and sq[1] == (1 if dy > 0 else 6) and two not in self.at and not self.same_field(sq, two):
                        goes.append(two)
            for t in goes:
                last = c.lower() == "p" and t[1] in (0, self.h - 1)
                for promo in ["q", "n", "r", "b", *self.extra] if last else [""]:
                    m = (sq, t, promo)
                    if not self.in_check(self.turn, self.after(m)[0]):
                        out.append(m)
        return out

    def push(self, m):
        self.past.append((self.at, self.turn, self.ep))
        self.at, self.ep = self.after(m)
        self.turn = "b" if self.turn == "w" else "w"

    def pop(self):
        self.at, self.turn, self.ep = self.past.pop()

    def null(self):
        self.past.append((self.at, self.turn, self.ep))
        self.turn, self.ep = "b" if self.turn == "w" else "w", None

    def name(self, m):
        a, b, promo = m
        return f"{'abcdefgh'[a[0]]}{a[1] + 1}{'abcdefgh'[b[0]]}{b[1] + 1}{promo}"

    def check(self):
        return self.in_check(self.turn, self.at)

    def key(self):
        return (frozenset(self.at.items()), self.turn, self.ep)

    def mate(self):
        return self.check() and not self.moves()

    def stale(self):
        return not self.check() and not self.moves()


# ---- solving ---------------------------------------------------------------------------------------------------


class Solver:
    def __init__(self, p, kind, goal):
        self.p, self.kind = p, kind
        self.end = p.mate if goal != "stalemate" else p.stale
        # Positions that came up before: what they are worth to the attacker, and those that lead nowhere.
        self.known, self.dead = {}, set()
        # Moves that decided the last position, by side and by moves left. They often decide the next one too.
        self.hit = {}

    def can_mate(self):
        for m in self.p.moves():
            self.p.push(m)
            hit = self.p.mate()
            self.p.pop()
            if hit:
                return True
        return False

    def wins(self, n):
        """The attacker is to move and has n moves."""
        if n < 1 or (self.kind == "reflex" and self.can_mate()):
            return False
        key = (self.p.key(), n)
        if key not in self.known:
            self.known[key] = False
            for m in self.likely(("w", n)):
                if self.after(m, n - 1):
                    self.known[key], self.hit["w", n] = True, m
                    break
        return self.known[key]

    def likely(self, where):
        """All moves, with the one that decided things last time in front."""
        moves, best = self.p.moves(), self.hit.get(where)
        if best in moves:
            moves.remove(best)
            moves.insert(0, best)
        return moves

    def after(self, m, n):
        self.p.push(m)
        ok = self.holds(n)
        self.p.pop()
        return ok

    def holds(self, n):
        """The defender is to move, and the attacker has n moves left."""
        p = self.p
        if self.kind == "direct":
            if self.end():
                return True
            if n == 0:
                return False
        if self.kind == "reflex" and self.can_mate():
            return True
        replies = self.likely(("b", n))
        if not replies:
            return False
        for r in replies:
            p.push(r)
            ok = (self.kind != "direct" and p.mate()) or (n > 0 and self.wins(n))
            p.pop()
            if not ok:
                self.hit["b", n] = r
                return False
        return True

    def keys(self, n):
        out = []
        if self.kind == "reflex" and self.can_mate():
            return out
        for m in self.p.moves():
            self.p.push(m)
            if self.holds(n - 1):
                out.append(self.p.name(m))
            self.p.pop()
        return out

    # Both sides together.

    def together(self, plies, line=()):
        out = []
        key = (self.p.key(), plies)
        if key in self.dead:
            return out
        for m in self.p.moves():
            self.p.push(m)
            if plies == 1:
                if self.end():
                    out.append([*line, self.p.name(m)])
            else:
                out += self.together(plies - 1, (*line, self.p.name(m)))
            self.p.pop()
        if not out:
            self.dead.add(key)
        return out

    def series(self, n, line=()):
        p, out = self.p, []
        key = (p.key(), -n)
        if key in self.dead:
            return out
        for m in p.moves():
            p.push(m)
            now = [*line, p.name(m)]
            if n > 1:
                if not p.check():
                    p.null()
                    out += self.series(n - 1, now)
                    p.pop()
            elif self.kind == "series":
                if self.end():
                    out.append(now)
            elif self.kind == "serieshelp":
                for r in p.moves():
                    p.push(r)
                    if self.end():
                        out.append([*now, p.name(r)])
                    p.pop()
            else:
                replies = p.moves()
                hits = []
                for r in replies:
                    p.push(r)
                    hits.append(p.mate())
                    p.pop()
                if replies and all(hits):
                    out.append([*now, p.name(replies[0])])
            p.pop()
        if not out:
            self.dead.add(key)
        return out


# ---- proof games -------------------------------------------------------------------------------------------------

NEVER = 99


def walk(step):
    """Fewest moves between all squares, for a piece that goes from a square to those in step(square)."""
    table = []
    for a in chess.SQUARES:
        far, edge = {a: 0}, [a]
        while edge:
            after = []
            for x in edge:
                for y in step(x):
                    if y not in far:
                        far[y] = far[x] + 1
                        after.append(y)
            edge = after
        table.append([far.get(b, NEVER) for b in chess.SQUARES])
    return table


def on_empty(kind):
    def step(sq):
        b = chess.Board(None)
        b.set_piece_at(sq, chess.Piece(kind, chess.WHITE))
        return b.attacks(sq)
    return step


def pawn(up):
    def step(sq):
        x, y = chess.square_file(sq), chess.square_rank(sq)
        if y in (0, 7):
            return []
        there = [chess.square(x + d, y + up) for d in (-1, 0, 1) if 0 <= x + d < 8]
        return there + ([chess.square(x, y + 2 * up)] if y == (1 if up > 0 else 6) else [])
    return step


WAY = {k: walk(on_empty(k)) for k in (chess.KNIGHT, chess.BISHOP, chess.ROOK, chess.QUEEN, chess.KING)}
PAWN = {chess.WHITE: walk(pawn(1)), chess.BLACK: walk(pawn(-1))}
LAST = {chess.WHITE: chess.SquareSet(chess.BB_RANK_8), chess.BLACK: chess.SquareSet(chess.BB_RANK_1)}
# A pawn that is promoted and then goes on as something else.
NEW = {(c, k): [[min(PAWN[c][a][s] + WAY[k][s][b] for s in LAST[c]) for b in chess.SQUARES] for a in chess.SQUARES] for c in chess.COLORS for k in WAY if k != chess.KING}


def missing(b, goal, side):
    """So many moves at least does a side need until its men stand as in the goal. Different places need different men."""
    total = 0
    castling = b.has_castling_rights(side)
    for kind in chess.PIECE_TYPES:
        have = b.pieces(kind, side)
        for hole in goal.pieces(kind, side) - have:
            if castling and chess.square_rank(hole) == (0 if side else 7):
                # Castling moves two men at once.
                if kind == chess.ROOK and chess.square_file(hole) in (3, 5):
                    continue
                if kind == chess.KING and chess.square_file(hole) in (2, 6):
                    total += 1
                    continue
            way = PAWN[side] if kind == chess.PAWN else WAY[kind]
            ways = [way[a][hole] for a in have]
            if kind not in (chess.PAWN, chess.KING):
                ways += [NEW[side, kind][a][hole] for a in b.pieces(chess.PAWN, side)]
            total += min(ways, default=NEVER)
    return total


def proof(x):
    """Counts all games that could still end in the diagram, a move at a time. Positions that several games lead to are kept once."""
    plies = round(2 * x["n"])
    goal = chess.Board(x["fen"])
    b = chess.Board()
    for u in x["line"]:
        if chess.Move.from_uci(u) not in b.legal_moves:
            return f"{u} is not legal"
        b.push_uci(u)
    if len(x["line"]) != plies or b.board_fen() != goal.board_fen() or b.turn != goal.turn:
        return "the game ends elsewhere"
    men = [chess.popcount(goal.occupied_co[c]) for c in (chess.BLACK, chess.WHITE)]
    layer = {None: [chess.Board(), 1]}
    for ply in range(plies):
        left = plies - ply - 1
        after = {}
        for here, games in layer.values():
            mover = here.turn
            for m in here.legal_moves:
                then = here.copy(stack=False)
                then.push(m)
                # Moves left for the side that has just moved, and for the other one.
                mine, theirs = left // 2, (left + 1) // 2
                own, foe = chess.popcount(then.occupied_co[mover]) - men[mover], chess.popcount(then.occupied_co[not mover]) - men[not mover]
                if not (0 <= own <= theirs and 0 <= foe <= mine) or missing(then, goal, mover) > mine or missing(then, goal, not mover) > theirs:
                    continue
                key = (then.pawns, then.knights, then.bishops, then.rooks, then.queens, then.kings, then.occupied_co[0], then.castling_rights, then.ep_square)
                if key in after:
                    after[key][1] += games
                else:
                    after[key] = [then, games]
        layer = after
        same = sum(games for then, games in layer.values() if then.board_fen() == goal.board_fen())
        if left and same:
            return f"{ply + 1} half-moves are enough"
    return "" if same == 1 else f"{same} games lead there"


def verdict(x):
    if x["kind"] == "proof":
        return proof(x)
    fairy = bool(x.get("twist")) or any(c in "ghmcalz" for c in x["fen"].split()[0].lower()) or x["fen"].split()[0].count("/") != 7
    p = Fairy(x["fen"], x.get("twist")) if fairy else Usual(x["fen"])
    s = Solver(p, x["kind"], x.get("goal", "mate"))
    n = x["n"]
    if x["kind"] in ("direct", "self", "reflex"):
        if n > 1 and s.wins(n - 1):
            return "has a shorter solution"
        found = s.keys(n)
        return "" if found == [x["line"][0]] else f"the first moves are {found}"
    if x["kind"] == "help":
        plies = round(n * 2)
        if any(s.together(k) for k in range(plies - 2, 0, -2)):
            return "has a shorter solution"
        found = s.together(plies)
        return "" if found == [x["line"]] else f"the solutions are {found[:4]}"
    if any(s.series(k) for k in range(n - 1, 0, -1)):
        return "has a shorter solution"
    found = s.series(n)
    good = len(found) == 1 and found[0][: int(n)] == x["line"][: int(n)] and (x["kind"] == "seriesself" or found[0] == x["line"])
    return "" if good else f"the solutions are {found[:4]}"


def main():
    part, parts = map(int, (sys.argv[2] if len(sys.argv) > 2 else "0/1").split("/"))
    bad = n = 0
    with open(sys.argv[1], encoding="utf-8") as f:
        for i, line in enumerate(f):
            if i % parts != part:
                continue
            x = json.loads(line)
            wrong = verdict(x)
            n += 1
            if wrong:
                bad += 1
                print(f"{x.get('id', i)} {x['kind']} {x['n']} {x['fen']}: {wrong}, not {x['line']}", flush=True)
    print(f"{n} problems solved again, {bad} wrong", flush=True)
    sys.exit(bad > 0)


main()
