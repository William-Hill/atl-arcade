"""Skate ATL, first BeltLine block (Ponce City Market -> North Ave): find a rail/ledge, grind it, bank a 3+ link
combo, keep skating the block back and forth. Positions are native metres (x, z); skater heading = (cos yaw, -sin yaw).
"""
import json, math, os
from autopilot.kit import *

HERE = os.path.dirname(os.path.abspath(__file__))
# The block: trail strip w83291378 from the lap start south to ~175 m (level.json strips).
BLOCK = [(-111.13, -893.97), (-107.4, -876.4), (-95.3, -822.0), (-94.9, -820.2), (-90.5, -805.1),
         (-67.3, -742.2), (-66.6, -736.1), (-68.2, -730.0), (-68.3, -725.5)]
CUM = [0.0]
for i in range(1, len(BLOCK)):
    CUM.append(CUM[-1] + math.hypot(BLOCK[i][0] - BLOCK[i - 1][0], BLOCK[i][1] - BLOCK[i - 1][1]))
LEN = CUM[-1]
# Grind edges of the block's skate objects (features.json grind edges placed like skate-features.js), >= 2 m
EDGES = [e for e in json.load(open(os.path.join(HERE, "run1-edges.json")))
         if math.hypot(e["b"][0] - e["a"][0], e["b"][2] - e["a"][2]) >= 2.0]
NICE = {"rack-rail": "flat bar rail", "path-ledge": "concrete ledge", "park-planter": "planter ledge",
        "dock-ledge": "long concrete ledge (6 m)"}


def wrapr(a):
    while a > math.pi: a -= 2 * math.pi
    while a < -math.pi: a += 2 * math.pi
    return a


def project(x, z):
    best = None
    for i in range(len(BLOCK) - 1):
        (ax, az), (bx, bz) = BLOCK[i], BLOCK[i + 1]
        dx, dz = bx - ax, bz - az
        L2 = dx * dx + dz * dz
        t = max(0.0, min(1.0, ((x - ax) * dx + (z - az) * dz) / L2))
        px, pz = ax + dx * t, az + dz * t
        d = math.hypot(x - px, z - pz)
        if best is None or d < best[1]:
            best = (CUM[i] + t * math.sqrt(L2), d)
    return best  # station, off-trail distance


def point_at(s):
    s = max(0.0, min(LEN, s))
    for i in range(len(BLOCK) - 1):
        if s <= CUM[i + 1] or i == len(BLOCK) - 2:
            t = (s - CUM[i]) / max(1e-6, CUM[i + 1] - CUM[i])
            (ax, az), (bx, bz) = BLOCK[i], BLOCK[i + 1]
            return (ax + (bx - ax) * t, az + (bz - az) * t)


class SkateBlock(Harness):
    goal = ("Skate the first BeltLine Eastside block (Ponce City Market south to North Avenue, ~175 m) like a new "
            "player: first find a rail or ledge and grind it (line up with it, then hold F), then bank a combo of 3+ "
            "links (e.g. grind, hop off with Space, land, then a Q/E dance; a combo banks when you roll on after the "
            "last move). Keep your speed up; at the block's end turn around and skate back.")
    tempo = 1.5
    tick_hz = 12.0
    switch_margin = 0.3
    stall_seconds = 0
    step_seconds = 0

    def setup(self, game):
        self.dir = 1          # +1 south (toward North Ave), -1 north (toward Ponce)
        self.held = set()
        self.log = {"press_misses": [], "speed_losses": [], "unseen_lines": [], "bonks": []}
        self.last_bonks = None
        self.slow_since = None
        self.gm = None
        self.gm_t = -99
        self.unseen_noted = set()
        self.plan = [
            Step("grind", "Find a rail or ledge, line up with it and grind it (hold F)",
                 lambda o: o["grinds_done"] > 0,
                 options=["line_up_and_grind_nearest", "line_up_and_grind_next", "skate_on", "turn_around",
                          "grind_and_hop_off_nearest"]),
            Step("combo3", "Bank a combo of 3 or more links (grind/hop/dance chained, then roll on)",
                 lambda o: o["three_link_banks"] > 0, options=None),
            Step("keep_skating", "Keep skating the block: more grinds and combos", lambda o: False, options=None),
        ]

    # ---- keys ----
    def keys(self, game, down):
        down = set(down)
        for k in self.held - down:
            game.release(k)
        for k in down:
            game.hold(k)
        self.held = down

    # ---- observation ----
    def observe(self, game):
        sk, combo = game.batch([lambda: game.get("atl", "skater"), lambda: game.get("atl", "combo")])
        t = game.t
        if t - self.gm_t > 4:
            try:
                self.gm = game.ret("atl.gate", "metrics")
            except Exception:
                pass
            self.gm_t = t
        x, y, z = sk["position"]
        yaw = sk["yaw"]
        hx, hz = math.cos(yaw), -math.sin(yaw)
        station, off = project(x, z)
        sp = abs(sk.get("speed") or 0)
        st = sk.get("state")
        stats = sk.get("stats") or {}
        # speed losses
        if self.last_bonks is not None and stats.get("bonks", 0) > self.last_bonks:
            self.log["bonks"].append({"t": round(t, 1), "at": [round(x, 1), round(z, 1)], "station": round(station)})
        self.last_bonks = stats.get("bonks", 0)
        if sp < 1.0 and st == "rolling":
            if self.slow_since is None:
                self.slow_since = (t, round(x, 1), round(z, 1), round(station))
        elif self.slow_since is not None:
            if t - self.slow_since[0] > 1.5:
                self.log["speed_losses"].append({"from": round(self.slow_since[0], 1), "to": round(t, 1),
                                                  "at": self.slow_since[1:3], "station": self.slow_since[3]})
            self.slow_since = None
        links = (combo or {}).get("links") or []
        gm = self.gm or {}
        # targets seen ahead: edges in front of the skater (within 60 deg of its heading) and within 40 m
        targets = []
        for e in EDGES:
            a, b = e["a"], e["b"]
            ux, uz = b[0] - a[0], b[2] - a[2]
            L = math.hypot(ux, uz); ux /= L; uz /= L
            if ux * hx + uz * hz < 0:       # ride it the way we're heading
                a, b, ux, uz = b, a, -ux, -uz
            along = (x - a[0]) * ux + (z - a[2]) * uz
            lat = -(x - a[0]) * uz + (z - a[2]) * ux
            dist = math.hypot(a[0] - x, a[2] - z)
            brg = math.degrees(wrapr(math.atan2(-(a[2] - z), a[0] - x) - yaw))  # + = left
            align = math.degrees(math.acos(max(-1, min(1, ux * hx + uz * hz))))
            obj = e["id"].rsplit(":", 1)[0]
            seen = dist < 40 and abs(brg) < 60
            if dist < 30 and abs(brg) >= 60 and along < -3:
                key = (obj, self.dir)
                if key not in self.unseen_noted:
                    self.unseen_noted.add(key)
                    self.log["unseen_lines"].append({"t": round(t, 1), "object": obj, "dist": round(dist, 1),
                                                     "bearing_left_deg": round(brg), "station": round(station)})
            if seen and along < -3:
                targets.append({"edge": e["id"], "object": obj, "kind": e["kind"],
                                "a": (a[0], a[2]), "u": (ux, uz), "len": L, "height": round(a[1] - y, 2),
                                "dist": dist, "bearing": brg, "align": align, "lat": lat})
        # one target per object, nearest first
        targets.sort(key=lambda t_: t_["dist"])
        uniq, seen_obj = [], set()
        for t_ in targets:
            if t_["object"] in seen_obj: continue
            seen_obj.add(t_["object"]); uniq.append(t_)
        return {"_sk": sk, "_t": t, "_x": x, "_z": z, "_yaw": yaw, "_targets": uniq[:2], "_station": station,
                "state": st, "speed_mps": round(sp, 1),
                "block_progress": f"{round(station)} of {round(LEN)} m from the Ponce end",
                "heading": "south toward North Avenue" if self.dir > 0 else "north toward Ponce City Market",
                "off_trail_m": round(off, 1),
                "at_block_end": (station > LEN - 6 and self.dir > 0) or (station < 6 and self.dir < 0),
                "grinding": sk.get("grind") is not None,
                "combo_links_now": [l.get("name") for l in links],
                "grinds_done": stats.get("snaps", 0),
                "three_link_banks": gm.get("threeLinkBanks", 0) or 0,
                "best_banked_links": gm.get("bestLinks", 0),
                "rails_or_ledges_seen_ahead": [self.tfacts(t_) for t_ in uniq[:2]]}

    def tfacts(self, t_):
        nice = NICE.get(t_["object"].split(":")[0], t_["kind"])
        side = "ahead" if abs(t_["bearing"]) < 12 else ("ahead-left" if t_["bearing"] > 0 else "ahead-right")
        return {"what": nice, "distance_m": round(t_["dist"]), "where": side,
                "turn_needed_deg": round(t_["align"]), "height_m": t_["height"]}

    # ---- steering ----
    def steer(self, game, tx, tz, push_to=8.5, tol=8, push=True):
        sk = self.last["_sk"]
        x, z, yaw = self.last["_x"], self.last["_z"], self.last["_yaw"]
        err = math.degrees(wrapr(math.atan2(-(tz - z), tx - x) - yaw))
        down = set()
        if err > tol: down.add("A")
        elif err < -tol: down.add("D")
        sp = abs(sk.get("speed") or 0)
        if push and sp < push_to and abs(err) < 70:
            down.add("W")
        return down, err

    def trail_target(self, ahead=7.0):
        s = self.last["_station"] + self.dir * ahead
        return point_at(s)

    # ---- executors ----
    def skate_on(self, game, obs, seconds=3.0):
        t0 = self.last["_t"]
        while self.last["_t"] - t0 < seconds:
            st = self.last["_station"]
            if (self.dir > 0 and st > LEN - 3) or (self.dir < 0 and st < 3):
                self.keys(game, set())
                return Result(True, "reached the block end")
            tx, tz = self.trail_target()
            down, _ = self.steer(game, tx, tz)
            self.keys(game, down)
            yield
        self.keys(game, set())
        return Result(True, "skated on")

    def turn_around(self, game, obs):
        self.dir = -self.dir
        t0 = self.last["_t"]
        while self.last["_t"] - t0 < 8:
            sp = abs(self.last["_sk"].get("speed") or 0)
            tx, tz = self.trail_target(6)
            down, err = self.steer(game, tx, tz, push_to=6, tol=10)
            if abs(err) > 60 and sp > 6:
                down.discard("W"); down.add("S")
            self.keys(game, down)
            if abs(err) < 20:
                break
            yield
        self.keys(game, set())
        return Result(True, "turned")

    def hop(self, game, obs):
        t0 = self.last["_t"]
        got_air = False
        while self.last["_t"] - t0 < 3.0:
            dt = self.last["_t"] - t0
            tx, tz = self.trail_target()
            down, _ = self.steer(game, tx, tz, push=False)
            if dt < 0.3: down.add("SpaceBar")
            self.keys(game, down)
            if self.last["state"] == "air": got_air = True
            if got_air and self.last["state"] == "rolling":
                self.keys(game, set())
                return Result(True, "hopped and landed")
            yield
        self.keys(game, set())
        if not got_air:
            self.log["press_misses"].append({"t": round(t0, 1), "press": "Space", "wanted": "hop",
                                             "result": "no air", "speed": obs["speed_mps"]})
        return Result(got_air, "landed" if got_air else "no hop")

    def dance(self, key, secs):
        def run(game, obs):
            t0 = self.last["_t"]
            styles0 = (self.last["_sk"].get("stats") or {}).get("styles", 0)
            started = False
            game.press(key)
            while self.last["_t"] - t0 < secs:
                tx, tz = self.trail_target()
                down, _ = self.steer(game, tx, tz, push=False, tol=14)
                self.keys(game, down)
                sk = self.last["_sk"]
                if sk.get("style") or (sk.get("stats") or {}).get("styles", 0) > styles0:
                    started = True
                yield
            self.keys(game, set())
            if not started:
                self.log["press_misses"].append({"t": round(t0, 1), "press": key, "wanted": "dance",
                                                 "result": "no dance started", "speed": obs["speed_mps"],
                                                 "state": obs["state"]})
            return Result(started, "danced" if started else "no dance")
        return run

    def grind(self, which, hop_off):
        def run(game, obs):
            if len(obs["_targets"]) <= which:
                return Result(False, "no target")
            tg = obs["_targets"][which]
            ax, az = tg["a"]; ux, uz = tg["u"]; L = tg["len"]
            snaps0 = (self.last["_sk"].get("stats") or {}).get("snaps", 0)
            t0 = self.last["_t"]
            f_down = False
            f_t = None
            grinded = False
            while self.last["_t"] - t0 < 14:
                sk = self.last["_sk"]
                x, z = self.last["_x"], self.last["_z"]
                along = (x - ax) * ux + (z - az) * uz
                lat = -(x - ax) * uz + (z - az) * ux
                st = sk.get("state")
                if sk.get("grind") is not None:
                    grinded = True
                    bal = (sk["grind"] or {}).get("balance", 0) or 0
                    down = {"F"}
                    if bal > 0.08: down.add("A")
                    elif bal < -0.08: down.add("D")
                    if hop_off and L - along < 1.1:
                        down.add("SpaceBar")
                    self.keys(game, down)
                    yield
                    continue
                if grinded:
                    # off the rail: let go and roll to the landing
                    tx, tz = ax + ux * (along + 8), az + uz * (along + 8)
                    down, _ = self.steer(game, tx, tz, push=False, tol=14)
                    self.keys(game, down)
                    if st == "rolling":
                        self.keys(game, set())
                        return Result(True, "grinded" + (" and hopped off" if hop_off else ""))
                    yield
                    continue
                if along > L - 0.5:
                    break   # passed it
                if along < -9:
                    tx, tz = ax - ux * 8.0, az - uz * 8.0     # approach point on the line
                    if math.hypot(tx - x, tz - z) < 2.5 or along > -10.5:
                        tx, tz = ax + ux * 2, az + uz * 2
                else:
                    look = max(2.0, along + 5.0)
                    tx, tz = ax + ux * look, az + uz * look
                down, err = self.steer(game, tx, tz, push_to=7.5, tol=5)
                hdg_err = math.degrees(math.acos(max(-1, min(1, math.cos(self.last["_yaw"]) * ux - math.sin(self.last["_yaw"]) * uz))))
                if along > -3.0 and abs(lat) < 1.0 and hdg_err < 40:
                    down.add("F")
                    if not f_down:
                        f_down, f_t = True, self.last["_t"]
                    down.discard("A"); down.discard("D")
                self.keys(game, down)
                yield
            self.keys(game, set())
            snaps = (self.last["_sk"].get("stats") or {}).get("snaps", 0)
            if snaps > snaps0 or grinded:
                return Result(True, "grinded")
            if f_down:
                self.log["press_misses"].append({"t": round(f_t, 1), "press": "F", "wanted": "grind " + tg["object"],
                                                 "result": "no snap", "lat": round(lat, 2)})
            return Result(False, "no snap (F held)" if f_down else "never lined up")
        return run

    def options(self, obs):
        self.last = obs
        opts = []
        tg = obs["_targets"]
        grinds_eff = lambda a, b: b["grinds_done"] > a["grinds_done"]
        ground = obs["state"] == "rolling" and not obs["grinding"]
        if ground and tg:
            opts.append(Option("line_up_and_grind_nearest", "Line up with the nearest rail/ledge seen ahead and grind it (hold F), roll off its end",
                               self.grind(0, False), facts={"target": self.tfacts(tg[0])}, effect=grinds_eff, max_seconds=16))
            opts.append(Option("grind_and_hop_off_nearest", "Line up with the nearest rail/ledge seen ahead, grind it, hop off its end with Space (adds a link)",
                               self.grind(0, True), facts={"target": self.tfacts(tg[0])}, effect=grinds_eff, max_seconds=16))
            if len(tg) > 1:
                opts.append(Option("line_up_and_grind_next", "Line up with the second rail/ledge seen ahead and grind it, hop off its end",
                                   self.grind(1, True), facts={"target": self.tfacts(tg[1])}, effect=grinds_eff, max_seconds=16))
        if ground and obs["speed_mps"] >= 2:
            opts.append(Option("hop", "Hop (Space) and land: a link", self.hop,
                               effect=lambda a, b: True))
            opts.append(Option("dance_trick_Q", "TRICK dance (Q) while rolling: a link when it ends (~1.2 s)",
                               self.dance("Q", 1.35), effect=None))
            opts.append(Option("dance_spin_E", "SPIN dance (E) while rolling: a link when it ends (~0.6 s)",
                               self.dance("E", 0.8), effect=None))
        if not obs["grinding"]:
            if not obs["at_block_end"]:
                opts.append(Option("skate_on", "Push (W) and steer along the trail for ~3 s; rolling on banks the combo",
                                   self.skate_on, effect=lambda a, b: True))
            opts.append(Option("turn_around", "Turn around and skate the other way along the block",
                               self.turn_around, urgent=obs["at_block_end"], interruptible=False,
                               effect=lambda a, b: True))
        return opts

    def idle(self, game, obs):
        self.last = obs
        self.keys(game, set())
        yield

    def status(self, obs):
        self.last = obs
        ev = dict(self.log)
        ev["gate"] = self.gm
        return Status("running", "", ev)

    def teardown(self, game):
        self.keys(game, set())
        try:
            m = game.ret("atl.gate", "metrics")
        except Exception as e:
            m = str(e)
        with open(os.path.join(HERE, "endlog.json"), "a") as f:
            f.write(json.dumps({"t": game.t, "metrics": m, "log": self.log}) + "\n")
