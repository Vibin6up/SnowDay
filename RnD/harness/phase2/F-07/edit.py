import sys
f=sys.argv[1]; s=open(f,encoding='utf-8').read()
def rep(a,b):
    global s
    assert s.count(a)==1,(s.count(a),a[:70]); s=s.replace(a,b)
rep('''  const U = SD.U, KEY = "snowDay.v1";
''','''  const U = SD.U, KEY = "snowDay.v1";
  const DEVICE_KEY = "snowDay.device.v1";   // sound, picture and voice choices of this computer: never part of a player's save
  const BAK_KEY = "snowDay.v1.bak";         // the last save that opened fine, renewed on the first visit of each day
  const CORRUPT_KEY = "snowDay.v1.corrupt.";   // + time: raw text of a save that could not be read. Never deleted here.
  const DEVICE_FIELDS = ["quality", "sound", "music", "musicVolume", "sfxVolume", "voiceName"];
''')
rep('''    notifyRemediation: true,
    teacherWebhookUrl: "",
''','''    notifyRemediation: true,
''')
rep('''      googleSub: p.googleSub || null, email: p.email || null, classId: p.classId || null,
''','''      classId: p.classId || null,   // never an email address or a Google id: this browser is shared
''')
rep('''        skills: Object.assign({}, obj(stats.skills)), daily: normDaily(stats.daily)
      },''','''        skills: Object.assign({}, obj(stats.skills)), daily: normDaily(stats.daily),
        topStars: normTopStars(stats.topStars, p.pendingSync)
      },''')
rep('''  function normPlayer(p) {
''','''  /** Did this finished game earn every star? */
  const allStars = (s) => !!s && s.type === "session" && !s.quit && +s.stars > 0 && +s.maxStars > 0 && +s.stars >= +s.maxStars;
  /* Games finished with every star. Older saves had no counter: count them once from the sync queue, which will be emptied
     when saves sync. */
  function normTopStars(n, queue) {
    if (n != null && isFinite(+n)) return Math.max(0, Math.floor(+n));
    return Array.isArray(queue) ? queue.filter(allStars).length : 0;
  }

  function normPlayer(p) {
''')
rep('''      id: p.id || U.uid(),''','''      id: p.id ? String(p.id) : U.uid(),''')
rep('''    out.teacherWebhookUrl = typeof s.teacherWebhookUrl === "string" ? s.teacherWebhookUrl.trim().slice(0, 500) : "";
''','''    delete out.teacherWebhookUrl;   // removed: it could send a child's name to any address
''')
a=s.index('  S.load = function () {'); b=s.index('  /** Local calendar day "YYYY-MM-DD"')
s=s[:a]+open(sys.argv[2],encoding='utf-8').read()+'\n'+s[b:]
a=s.index('''  /**
   * Save only the current player's clock,'''); b=s.index('  function today(p) {')
s=s[:a]+'''  /**
   * Save the current player's clock now (with anything else still waiting). flush() merges with what another tab saved, so
   * this cannot take back its coins; same-day counts never go down.
   */
  let clockSaved = "";
  S.saveClock = function () {
    const p = S.player; if (!p || !p.clock || !S.players.includes(p)) return false;
    const c = S.clockOf(p), key = p.id + JSON.stringify(Object.assign({}, c, { last: 0 }));
    if (!dirty && key === clockSaved) return true;   // page close asks twice
    // the save was cleared by someone: a clock alone must not bring it back
    if (!dirty) try { if (lastRaw && localStorage.getItem(KEY) == null) return false; } catch (e) { return false; }
    c.last = Date.now();
    if (!flush()) return false;
    clockSaved = p.id + JSON.stringify(Object.assign({}, c, { last: 0 }));
    return true;
  };
'''+s[b:]
rep('''    const p = S.player; if (!p || !itemId) return false;
    price =''','''    const p = S.player; if (!p || !itemId) return false;
    sync();   // coins may have been spent in another tab
    price =''')
rep('''p.owned.push(String(itemId));
    touch(p); S.persist(); return true;''','''p.owned.push(String(itemId));
    touch(p); S.persist(true); return true;''')
rep('''    p.pendingSync.push(Object.assign({ type: "session", game: gameId, score: score == null ? null : score, day: S.dayKey(), t: Date.now() }, session || {}));
''','''    const entry = Object.assign({ type: "session", game: gameId, score: score == null ? null : score, day: S.dayKey(), t: Date.now() }, session || {});
    p.pendingSync.push(entry);
    if (allStars(entry)) p.stats.topStars = (p.stats.topStars || 0) + 1;
''')
open(f,'w',encoding='utf-8').write(s)
