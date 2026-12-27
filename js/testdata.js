// お試しモード（Firebase未設定のとき）で最初に表示するテスト用のカップ戦。実際の大会の記録です。
// 公開中のFirebaseには自動では入れません。編集モードでログインした編集者が、カップ戦一覧の
// 「見本をテストデータに入れ替える」を押したときだけ、固定ID crefre1 / crefre2 で登録されます。
export const TEST_TOURNAMENTS = {
 refre: {
  "name": "第10回 re-Fre Cup U12 ≪2026≫",
  "start": "2026-12-27",
  "end": "2026-12-27",
  "venue": "",
  "category": "U12",
  "win": 3,
  "draw": 1,
  "loss": 0,
  "teams": {
   "tiq7zg3": {
    "name": "VEGA.jr",
    "g": "go9hlsl",
    "color": "#d7263d",
    "order": 1798386443339
   },
   "tjxjud0": {
    "name": "NEOS FC",
    "g": "go9hlsl",
    "color": "#1b6ca8",
    "order": 1798386443340
   },
   "t969ove": {
    "name": "古河SS",
    "g": "go9hlsl",
    "color": "#f2b705",
    "order": 1798386443341
   },
   "thqf8ff": {
    "name": "FCアビリスタ M",
    "g": "go9hlsl",
    "color": "#2e8b57",
    "order": 1798386443342
   },
   "t2qlxg6": {
    "name": "TEAMリフレSC B",
    "g": "go9hlsl",
    "color": "#7b3fa0",
    "order": 1798386443343
   },
   "t46d38m": {
    "name": "大谷北FC",
    "g": "g4i1q38",
    "color": "#e8731a",
    "order": 1798386443628
   },
   "t258fri": {
    "name": "太田南FC",
    "g": "g4i1q38",
    "color": "#17a2a2",
    "order": 1798386443629
   },
   "t5d2a2h": {
    "name": "FCチベッタ",
    "g": "g4i1q38",
    "color": "#5b4636",
    "order": 1798386443630
   },
   "t415e9h": {
    "name": "FCアビリスタ H",
    "g": "g4i1q38",
    "color": "#c2185b",
    "order": 1798386443631
   },
   "t3ng2nt": {
    "name": "TEAMリフレSC A",
    "g": "g4i1q38",
    "color": "#3d4f9f",
    "order": 1798386443632
   }
  },
  "groups": {
   "go9hlsl": {
    "name": "Aリーグ",
    "order": 1798386442769
   },
   "g4i1q38": {
    "name": "Bリーグ",
    "order": 1798386443041
   }
  },
  "brackets": {
   "b688p8x": {
    "name": "順位別トーナメント",
    "size": 10,
    "start": 1,
    "order": 1798406465650,
    "fmt": "place",
    "preset": "same"
   }
  },
  "matches": {
   "mbajxll": {
    "k": "g",
    "g": "go9hlsl",
    "h": "T:tiq7zg3",
    "a": "T:tjxjud0",
    "date": "2026-12-27",
    "time": "09:40",
    "court": "A",
    "hs": 0,
    "as": 1,
    "ref": "S:A1"
   },
   "mifddp8": {
    "k": "g",
    "g": "g4i1q38",
    "h": "T:t46d38m",
    "a": "T:t258fri",
    "date": "2026-12-27",
    "time": "10:05",
    "court": "A",
    "hs": 1,
    "as": 1,
    "ref": "S:B1"
   },
   "m0a9pam": {
    "k": "g",
    "g": "go9hlsl",
    "h": "T:tiq7zg3",
    "a": "T:t2qlxg6",
    "date": "2026-12-27",
    "time": "10:30",
    "court": "A",
    "hs": 0,
    "as": 0,
    "ref": "S:A5"
   },
   "mirp3z4": {
    "k": "g",
    "g": "g4i1q38",
    "h": "T:t46d38m",
    "a": "T:t3ng2nt",
    "date": "2026-12-27",
    "time": "10:55",
    "court": "A",
    "hs": 0,
    "as": 2,
    "ref": "S:B5"
   },
   "mwqsw7y": {
    "k": "g",
    "g": "go9hlsl",
    "h": "T:tjxjud0",
    "a": "T:t2qlxg6",
    "date": "2026-12-27",
    "time": "11:20",
    "court": "A",
    "hs": 0,
    "as": 0,
    "ref": "S:A2"
   },
   "m2fdxpk": {
    "k": "g",
    "g": "g4i1q38",
    "h": "T:t258fri",
    "a": "T:t3ng2nt",
    "date": "2026-12-27",
    "time": "11:45",
    "court": "A",
    "hs": 0,
    "as": 0,
    "ref": "S:B2"
   },
   "m9w4sc6": {
    "k": "g",
    "g": "go9hlsl",
    "h": "T:tiq7zg3",
    "a": "T:t969ove",
    "date": "2026-12-27",
    "time": "12:10",
    "court": "A",
    "hs": 1,
    "as": 0,
    "ref": "S:A1"
   },
   "mol40f6": {
    "k": "g",
    "g": "g4i1q38",
    "h": "T:t46d38m",
    "a": "T:t5d2a2h",
    "date": "2026-12-27",
    "time": "12:35",
    "court": "A",
    "ref": "S:B1"
   },
   "mp5k0pj": {
    "k": "g",
    "g": "go9hlsl",
    "h": "T:tjxjud0",
    "a": "T:thqf8ff",
    "date": "2026-12-27",
    "time": "13:00",
    "court": "A",
    "ref": "S:A2"
   },
   "m1gpmlv": {
    "k": "g",
    "g": "g4i1q38",
    "h": "T:t258fri",
    "a": "T:t415e9h",
    "date": "2026-12-27",
    "time": "13:25",
    "court": "A",
    "ref": "S:B2"
   },
   "mj9fs4w": {
    "k": "g",
    "g": "go9hlsl",
    "h": "T:t969ove",
    "a": "T:thqf8ff",
    "date": "2026-12-27",
    "time": "09:40",
    "court": "B",
    "hs": 0,
    "as": 4,
    "ref": "S:A4"
   },
   "mjx8huh": {
    "k": "g",
    "g": "g4i1q38",
    "h": "T:t5d2a2h",
    "a": "T:t415e9h",
    "date": "2026-12-27",
    "time": "10:05",
    "court": "B",
    "hs": 0,
    "as": 0,
    "ref": "S:B4"
   },
   "mkwfr8y": {
    "k": "g",
    "g": "go9hlsl",
    "h": "T:tjxjud0",
    "a": "T:t969ove",
    "date": "2026-12-27",
    "time": "10:30",
    "court": "B",
    "hs": 1,
    "as": 1,
    "ref": "S:A3"
   },
   "mp9sixq": {
    "k": "g",
    "g": "g4i1q38",
    "h": "T:t258fri",
    "a": "T:t5d2a2h",
    "date": "2026-12-27",
    "time": "10:55",
    "court": "B",
    "hs": 1,
    "as": 1,
    "ref": "S:B3"
   },
   "my6q8j3": {
    "k": "g",
    "g": "go9hlsl",
    "h": "T:tiq7zg3",
    "a": "T:thqf8ff",
    "date": "2026-12-27",
    "time": "11:20",
    "court": "B",
    "hs": 0,
    "as": 4,
    "ref": "S:A4"
   },
   "m91gzxs": {
    "k": "g",
    "g": "g4i1q38",
    "h": "T:t46d38m",
    "a": "T:t415e9h",
    "date": "2026-12-27",
    "time": "11:45",
    "court": "B",
    "hs": 0,
    "as": 1,
    "ref": "S:B4"
   },
   "mmeyr0c": {
    "k": "g",
    "g": "go9hlsl",
    "h": "T:thqf8ff",
    "a": "T:t2qlxg6",
    "date": "2026-12-27",
    "time": "12:10",
    "court": "B",
    "hs": 4,
    "as": 0,
    "ref": "S:A5"
   },
   "mndmdt9": {
    "k": "g",
    "g": "g4i1q38",
    "h": "T:t415e9h",
    "a": "T:t3ng2nt",
    "date": "2026-12-27",
    "time": "12:35",
    "court": "B",
    "ref": "S:B5"
   },
   "mnwhi3d": {
    "k": "g",
    "g": "go9hlsl",
    "h": "T:t969ove",
    "a": "T:t2qlxg6",
    "date": "2026-12-27",
    "time": "13:00",
    "court": "B",
    "ref": "S:A3"
   },
   "mcauy4k": {
    "k": "g",
    "g": "g4i1q38",
    "h": "T:t5d2a2h",
    "a": "T:t3ng2nt",
    "date": "2026-12-27",
    "time": "13:25",
    "court": "B",
    "ref": "S:B3"
   },
   "mr8y85c": {
    "k": "b",
    "b": "b688p8x",
    "no": 1,
    "rn": "4位決定戦",
    "h": "G:go9hlsl:4",
    "a": "G:g4i1q38:4",
    "pw": 7,
    "pl": 8,
    "date": "2026-12-27",
    "time": "14:00",
    "court": "A",
    "ref": "当該"
   },
   "mts6bj2": {
    "k": "b",
    "b": "b688p8x",
    "no": 2,
    "rn": "5位決定戦",
    "h": "G:go9hlsl:5",
    "a": "G:g4i1q38:5",
    "pw": 9,
    "pl": 10,
    "date": "2026-12-27",
    "time": "14:00",
    "court": "B",
    "ref": "当該"
   },
   "mh4x5b0": {
    "k": "b",
    "b": "b688p8x",
    "no": 3,
    "rn": "2位決定戦",
    "h": "G:go9hlsl:2",
    "a": "G:g4i1q38:2",
    "pw": 3,
    "pl": 4,
    "date": "2026-12-27",
    "time": "14:40",
    "court": "A",
    "ref": "当該"
   },
   "m2wylrp": {
    "k": "b",
    "b": "b688p8x",
    "no": 4,
    "rn": "3位決定戦",
    "h": "G:go9hlsl:3",
    "a": "G:g4i1q38:3",
    "pw": 5,
    "pl": 6,
    "date": "2026-12-27",
    "time": "14:40",
    "court": "B",
    "ref": "当該"
   },
   "mfq1o6s": {
    "k": "b",
    "b": "b688p8x",
    "no": 5,
    "rn": "1位決定戦",
    "h": "G:go9hlsl:1",
    "a": "G:g4i1q38:1",
    "pw": 1,
    "pl": 2,
    "date": "2026-12-27",
    "time": "15:20",
    "court": "A",
    "ref": "当該"
   }
  }
 },
 quad: {
  "name": "リフレカップ（4リーグ）",
  "start": "2026-12-27",
  "end": "2026-12-27",
  "venue": "",
  "category": "",
  "win": 3,
  "draw": 1,
  "loss": 0,
  "teams": {
   "tkfmxy9": {
    "name": "前橋ジュニア",
    "g": "gsy2ew3",
    "color": "#d7263d",
    "order": 1798386640658
   },
   "t8x82ov": {
    "name": "アイデンティみらい",
    "g": "gsy2ew3",
    "color": "#1b6ca8",
    "order": 1798386640659
   },
   "t853pjf": {
    "name": "FC FANTAGIOL SAITAMA",
    "g": "gsy2ew3",
    "color": "#f2b705",
    "order": 1798386640660
   },
   "tqck40l": {
    "name": "ネオスFC",
    "g": "gsy2ew3",
    "color": "#2e8b57",
    "order": 1798386640661
   },
   "t0c8tqr": {
    "name": "FCがむしゃら",
    "g": "g0uhpke",
    "color": "#7b3fa0",
    "order": 1798386641244
   },
   "trap8g9": {
    "name": "SUGITO UNITED FC",
    "g": "g0uhpke",
    "color": "#e8731a",
    "order": 1798386641245
   },
   "t3k0s6i": {
    "name": "ダイナモ川越FC",
    "g": "g0uhpke",
    "color": "#17a2a2",
    "order": 1798386641246
   },
   "t7k029e": {
    "name": "ARCOIRIS FC",
    "g": "g0uhpke",
    "color": "#5b4636",
    "order": 1798386641247
   },
   "tklzxd1": {
    "name": "太田南FC",
    "g": "g479t2j",
    "color": "#c2185b",
    "order": 1798386641825
   },
   "t421m1n": {
    "name": "FCアビリスタ",
    "g": "g479t2j",
    "color": "#3d4f9f",
    "order": 1798386641826
   },
   "t51demn": {
    "name": "戸塚FCJ",
    "g": "g479t2j",
    "color": "#8aa61d",
    "order": 1798386641827
   },
   "ti8e9q1": {
    "name": "プログレッソサッカークラブ",
    "g": "g479t2j",
    "color": "#4a4a4a",
    "order": 1798386641828
   },
   "tdjovkr": {
    "name": "TEAM re-F-re SC",
    "g": "g8ezxgm",
    "color": "#d7263d",
    "order": 1798386642405
   },
   "tw4j2vb": {
    "name": "EC FUJIMINO",
    "g": "g8ezxgm",
    "color": "#1b6ca8",
    "order": 1798386642406
   },
   "tasw22n": {
    "name": "REPLO SC",
    "g": "g8ezxgm",
    "color": "#f2b705",
    "order": 1798386642407
   },
   "tf6bs66": {
    "name": "JSC GRANT",
    "g": "g8ezxgm",
    "color": "#2e8b57",
    "order": 1798386642408
   }
  },
  "groups": {
   "gsy2ew3": {
    "name": "Aリーグ",
    "order": 1798386640358
   },
   "g0uhpke": {
    "name": "Bリーグ",
    "order": 1798386640933
   },
   "g479t2j": {
    "name": "Cリーグ",
    "order": 1798386641520
   },
   "g8ezxgm": {
    "name": "Dリーグ",
    "order": 1798386642101
   }
  },
  "brackets": {
   "b03x2zs": {
    "name": "順位別トーナメント",
    "size": 16,
    "start": 1,
    "order": 1798406468343,
    "fmt": "place",
    "preset": "quad"
   }
  },
  "matches": {
   "mt0hvbs": {
    "k": "g",
    "g": "gsy2ew3",
    "h": "T:tkfmxy9",
    "a": "T:t8x82ov",
    "date": "2026-12-27",
    "time": "08:40",
    "court": "A",
    "hs": 0,
    "as": 1,
    "ref": "S:A1"
   },
   "m37wt0o": {
    "k": "g",
    "g": "gsy2ew3",
    "h": "T:t853pjf",
    "a": "T:tqck40l",
    "date": "2026-12-27",
    "time": "08:40",
    "court": "B",
    "hs": 1,
    "as": 1,
    "ref": "S:A4"
   },
   "mmg0q0o": {
    "k": "g",
    "g": "g0uhpke",
    "h": "T:t0c8tqr",
    "a": "T:trap8g9",
    "date": "2026-12-27",
    "time": "08:40",
    "court": "C",
    "hs": 0,
    "as": 1,
    "ref": "S:B1"
   },
   "mscohy4": {
    "k": "g",
    "g": "g0uhpke",
    "h": "T:t3k0s6i",
    "a": "T:t7k029e",
    "date": "2026-12-27",
    "time": "09:05",
    "court": "A",
    "hs": 0,
    "as": 0,
    "ref": "S:B4"
   },
   "mhh43qr": {
    "k": "g",
    "g": "g479t2j",
    "h": "T:tklzxd1",
    "a": "T:t421m1n",
    "date": "2026-12-27",
    "time": "09:05",
    "court": "B",
    "hs": 1,
    "as": 2,
    "ref": "S:C1"
   },
   "mqh8d26": {
    "k": "g",
    "g": "g479t2j",
    "h": "T:t51demn",
    "a": "T:ti8e9q1",
    "date": "2026-12-27",
    "time": "09:05",
    "court": "C",
    "hs": 1,
    "as": 1,
    "ref": "S:C4"
   },
   "m2bcrc7": {
    "k": "g",
    "g": "g8ezxgm",
    "h": "T:tdjovkr",
    "a": "T:tw4j2vb",
    "date": "2026-12-27",
    "time": "09:30",
    "court": "A",
    "hs": 1,
    "as": 1,
    "ref": "S:D1"
   },
   "m7cpluj": {
    "k": "g",
    "g": "g8ezxgm",
    "h": "T:tasw22n",
    "a": "T:tf6bs66",
    "date": "2026-12-27",
    "time": "09:30",
    "court": "B",
    "hs": 1,
    "as": 2,
    "ref": "S:D4"
   },
   "mfh11r1": {
    "k": "g",
    "g": "gsy2ew3",
    "h": "T:tkfmxy9",
    "a": "T:t853pjf",
    "date": "2026-12-27",
    "time": "09:30",
    "court": "C",
    "hs": 0,
    "as": 1,
    "ref": "S:A3"
   },
   "mgdzqza": {
    "k": "g",
    "g": "gsy2ew3",
    "h": "T:t8x82ov",
    "a": "T:tqck40l",
    "date": "2026-12-27",
    "time": "09:55",
    "court": "A",
    "hs": 2,
    "as": 0,
    "ref": "S:A2"
   },
   "mwhkw3z": {
    "k": "g",
    "g": "g0uhpke",
    "h": "T:t0c8tqr",
    "a": "T:t3k0s6i",
    "date": "2026-12-27",
    "time": "09:55",
    "court": "B",
    "hs": 0,
    "as": 0,
    "ref": "S:B3"
   },
   "mpjiqqd": {
    "k": "g",
    "g": "g0uhpke",
    "h": "T:trap8g9",
    "a": "T:t7k029e",
    "date": "2026-12-27",
    "time": "09:55",
    "court": "C",
    "hs": 0,
    "as": 0,
    "ref": "S:B2"
   },
   "m1xxiyn": {
    "k": "g",
    "g": "g479t2j",
    "h": "T:tklzxd1",
    "a": "T:t51demn",
    "date": "2026-12-27",
    "time": "10:20",
    "court": "A",
    "hs": 1,
    "as": 1,
    "ref": "S:C3"
   },
   "mzr5i0e": {
    "k": "g",
    "g": "g479t2j",
    "h": "T:t421m1n",
    "a": "T:ti8e9q1",
    "date": "2026-12-27",
    "time": "10:20",
    "court": "B",
    "hs": 2,
    "as": 0,
    "ref": "S:C2"
   },
   "mlxvwls": {
    "k": "g",
    "g": "g8ezxgm",
    "h": "T:tdjovkr",
    "a": "T:tasw22n",
    "date": "2026-12-27",
    "time": "10:20",
    "court": "C",
    "hs": 2,
    "as": 0,
    "ref": "S:D3"
   },
   "mcydiri": {
    "k": "g",
    "g": "g8ezxgm",
    "h": "T:tw4j2vb",
    "a": "T:tf6bs66",
    "date": "2026-12-27",
    "time": "10:45",
    "court": "A",
    "hs": 0,
    "as": 2,
    "ref": "S:D2"
   },
   "maqtqur": {
    "k": "g",
    "g": "gsy2ew3",
    "h": "T:tkfmxy9",
    "a": "T:tqck40l",
    "date": "2026-12-27",
    "time": "10:45",
    "court": "B",
    "hs": 2,
    "as": 1,
    "ref": "S:A1"
   },
   "mq077f9": {
    "k": "g",
    "g": "gsy2ew3",
    "h": "T:t8x82ov",
    "a": "T:t853pjf",
    "date": "2026-12-27",
    "time": "10:45",
    "court": "C",
    "hs": 0,
    "as": 2,
    "ref": "S:A2"
   },
   "mms7yah": {
    "k": "g",
    "g": "g0uhpke",
    "h": "T:t0c8tqr",
    "a": "T:t7k029e",
    "date": "2026-12-27",
    "time": "11:10",
    "court": "A",
    "hs": 0,
    "as": 1,
    "ref": "S:B1"
   },
   "moe5m67": {
    "k": "g",
    "g": "g0uhpke",
    "h": "T:trap8g9",
    "a": "T:t3k0s6i",
    "date": "2026-12-27",
    "time": "11:10",
    "court": "B",
    "hs": 3,
    "as": 0,
    "ref": "S:B2"
   },
   "mv7m72l": {
    "k": "g",
    "g": "g479t2j",
    "h": "T:tklzxd1",
    "a": "T:ti8e9q1",
    "date": "2026-12-27",
    "time": "11:10",
    "court": "C",
    "hs": 1,
    "as": 0,
    "ref": "S:C1"
   },
   "mhjmy9s": {
    "k": "g",
    "g": "g479t2j",
    "h": "T:t421m1n",
    "a": "T:t51demn",
    "date": "2026-12-27",
    "time": "11:35",
    "court": "A",
    "hs": 1,
    "as": 1,
    "ref": "S:C2"
   },
   "m5pv9jb": {
    "k": "g",
    "g": "g8ezxgm",
    "h": "T:tdjovkr",
    "a": "T:tf6bs66",
    "date": "2026-12-27",
    "time": "11:35",
    "court": "B",
    "hs": 2,
    "as": 0,
    "ref": "S:D1"
   },
   "mhqdcl2": {
    "k": "g",
    "g": "g8ezxgm",
    "h": "T:tw4j2vb",
    "a": "T:tasw22n",
    "date": "2026-12-27",
    "time": "11:35",
    "court": "C",
    "hs": 1,
    "as": 1,
    "ref": "S:D2"
   },
   "mp6e1rr": {
    "k": "b",
    "b": "b03x2zs",
    "no": 1,
    "rn": "9〜16位 1回戦",
    "h": "G:gsy2ew3:3",
    "a": "G:g0uhpke:4",
    "date": "2026-12-27",
    "time": "12:00",
    "court": "A",
    "ref": "当該"
   },
   "m6ndk0f": {
    "k": "b",
    "b": "b03x2zs",
    "no": 2,
    "rn": "9〜16位 1回戦",
    "h": "G:g479t2j:3",
    "a": "G:g8ezxgm:4",
    "date": "2026-12-27",
    "time": "12:00",
    "court": "B",
    "ref": "当該"
   },
   "me7yiyg": {
    "k": "b",
    "b": "b03x2zs",
    "no": 3,
    "rn": "9〜16位 1回戦",
    "h": "G:g0uhpke:3",
    "a": "G:gsy2ew3:4",
    "date": "2026-12-27",
    "time": "12:00",
    "court": "C",
    "ref": "当該"
   },
   "m1lnk1o": {
    "k": "b",
    "b": "b03x2zs",
    "no": 4,
    "rn": "1〜8位 1回戦",
    "h": "G:gsy2ew3:1",
    "a": "G:g0uhpke:2",
    "date": "2026-12-27",
    "time": "12:30",
    "court": "A",
    "ref": "当該"
   },
   "m08zt52": {
    "k": "b",
    "b": "b03x2zs",
    "no": 5,
    "rn": "1〜8位 1回戦",
    "h": "G:g479t2j:1",
    "a": "G:g8ezxgm:2",
    "date": "2026-12-27",
    "time": "12:30",
    "court": "B",
    "ref": "当該"
   },
   "m1adn0c": {
    "k": "b",
    "b": "b03x2zs",
    "no": 6,
    "rn": "9〜16位 1回戦",
    "h": "G:g8ezxgm:3",
    "a": "G:g479t2j:4",
    "date": "2026-12-27",
    "time": "12:30",
    "court": "C",
    "ref": "当該"
   },
   "mcnq7zd": {
    "k": "b",
    "b": "b03x2zs",
    "no": 7,
    "rn": "1〜8位 1回戦",
    "h": "G:g0uhpke:1",
    "a": "G:gsy2ew3:2",
    "date": "2026-12-27",
    "time": "13:00",
    "court": "A",
    "ref": "当該"
   },
   "mgs4wcc": {
    "k": "b",
    "b": "b03x2zs",
    "no": 8,
    "rn": "1〜8位 1回戦",
    "h": "G:g8ezxgm:1",
    "a": "G:g479t2j:2",
    "date": "2026-12-27",
    "time": "13:00",
    "court": "B",
    "ref": "当該"
   },
   "mpbgtep": {
    "k": "b",
    "b": "b03x2zs",
    "no": 9,
    "rn": "13〜16位 準決勝",
    "h": "L:mp6e1rr",
    "a": "L:m6ndk0f",
    "date": "2026-12-27",
    "time": "13:00",
    "court": "C",
    "ref": "当該"
   },
   "mp6ab7t": {
    "k": "b",
    "b": "b03x2zs",
    "no": 10,
    "rn": "9〜12位 準決勝",
    "h": "W:mp6e1rr",
    "a": "W:m6ndk0f",
    "date": "2026-12-27",
    "time": "13:30",
    "court": "A",
    "ref": "当該"
   },
   "myvmv0j": {
    "k": "b",
    "b": "b03x2zs",
    "no": 11,
    "rn": "9〜12位 準決勝",
    "h": "W:me7yiyg",
    "a": "W:m1adn0c",
    "date": "2026-12-27",
    "time": "13:30",
    "court": "B",
    "ref": "当該"
   },
   "mn1ih9l": {
    "k": "b",
    "b": "b03x2zs",
    "no": 12,
    "rn": "13〜16位 準決勝",
    "h": "L:me7yiyg",
    "a": "L:m1adn0c",
    "date": "2026-12-27",
    "time": "13:30",
    "court": "C",
    "ref": "当該"
   },
   "mb38n0v": {
    "k": "b",
    "b": "b03x2zs",
    "no": 13,
    "rn": "1〜4位 準決勝",
    "h": "W:m1lnk1o",
    "a": "W:m08zt52",
    "date": "2026-12-27",
    "time": "14:00",
    "court": "A",
    "ref": "当該"
   },
   "mmvrvyf": {
    "k": "b",
    "b": "b03x2zs",
    "no": 14,
    "rn": "5〜8位 準決勝",
    "h": "L:m1lnk1o",
    "a": "L:m08zt52",
    "date": "2026-12-27",
    "time": "14:00",
    "court": "B",
    "ref": "当該"
   },
   "m42wqmc": {
    "k": "b",
    "b": "b03x2zs",
    "no": 15,
    "rn": "5〜8位 準決勝",
    "h": "L:mcnq7zd",
    "a": "L:mgs4wcc",
    "date": "2026-12-27",
    "time": "14:00",
    "court": "C",
    "ref": "当該"
   },
   "mk7f9w8": {
    "k": "b",
    "b": "b03x2zs",
    "no": 16,
    "rn": "1〜4位 準決勝",
    "h": "W:mcnq7zd",
    "a": "W:mgs4wcc",
    "date": "2026-12-27",
    "time": "14:30",
    "court": "A",
    "ref": "当該"
   },
   "mfcrv25": {
    "k": "b",
    "b": "b03x2zs",
    "no": 17,
    "rn": "13・14位決定戦",
    "h": "W:mpbgtep",
    "a": "W:mn1ih9l",
    "pw": 13,
    "pl": 14,
    "date": "2026-12-27",
    "time": "14:30",
    "court": "B",
    "ref": "当該"
   },
   "m3lnmg1": {
    "k": "b",
    "b": "b03x2zs",
    "no": 18,
    "rn": "15・16位決定戦",
    "h": "L:mpbgtep",
    "a": "L:mn1ih9l",
    "pw": 15,
    "pl": 16,
    "date": "2026-12-27",
    "time": "14:30",
    "court": "C",
    "ref": "当該"
   },
   "mdhtmli": {
    "k": "b",
    "b": "b03x2zs",
    "no": 19,
    "rn": "9・10位決定戦",
    "h": "W:mp6ab7t",
    "a": "W:myvmv0j",
    "pw": 9,
    "pl": 10,
    "date": "2026-12-27",
    "time": "15:00",
    "court": "A",
    "ref": "当該"
   },
   "mr5vf3q": {
    "k": "b",
    "b": "b03x2zs",
    "no": 20,
    "rn": "11・12位決定戦",
    "h": "L:mp6ab7t",
    "a": "L:myvmv0j",
    "pw": 11,
    "pl": 12,
    "date": "2026-12-27",
    "time": "15:00",
    "court": "B",
    "ref": "当該"
   },
   "mf3m0ho": {
    "k": "b",
    "b": "b03x2zs",
    "no": 21,
    "rn": "7・8位決定戦",
    "h": "L:mmvrvyf",
    "a": "L:m42wqmc",
    "pw": 7,
    "pl": 8,
    "date": "2026-12-27",
    "time": "15:00",
    "court": "C",
    "ref": "当該"
   },
   "mm5npgk": {
    "k": "b",
    "b": "b03x2zs",
    "no": 22,
    "rn": "1・2位決定戦（決勝）",
    "h": "W:mb38n0v",
    "a": "W:mk7f9w8",
    "pw": 1,
    "pl": 2,
    "date": "2026-12-27",
    "time": "15:30",
    "court": "A",
    "ref": "当該"
   },
   "mxgwtsl": {
    "k": "b",
    "b": "b03x2zs",
    "no": 23,
    "rn": "3・4位決定戦",
    "h": "L:mb38n0v",
    "a": "L:mk7f9w8",
    "pw": 3,
    "pl": 4,
    "date": "2026-12-27",
    "time": "15:30",
    "court": "B",
    "ref": "当該"
   },
   "mpt8tna": {
    "k": "b",
    "b": "b03x2zs",
    "no": 24,
    "rn": "5・6位決定戦",
    "h": "W:mmvrvyf",
    "a": "W:m42wqmc",
    "pw": 5,
    "pl": 6,
    "date": "2026-12-27",
    "time": "15:30",
    "court": "C",
    "ref": "当該"
   }
  }
 },
};

// 公開中の見本カップ戦（以前のお試しモードの見本大会）のID
export const SAMPLE_CUP_IDS = ['cl8dvs1', 'cziu2rk'];
// テスト用カップ戦を公開中に登録するときの固定ID
export const TEST_CUP_IDS = { refre: 'crefre1', quad: 'crefre2' };

// 見本をテストデータに入れ替える計画。index は meta/index の items。
// 見本が1件もなければ何もしない。すでにある crefre1 / crefre2 は上書きしない（何度実行しても同じ結果になる）。
export function planSampleReplacement(index) {
  const items = index || {};
  const remove = SAMPLE_CUP_IDS.filter(id => id in items);
  if (!remove.length) return { show: false, create: [], remove: [] };
  const create = Object.entries(TEST_CUP_IDS).filter(([, id]) => !(id in items)).map(([key, id]) => ({ id, key }));
  return { show: true, create, remove };
}
