(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const esc = (value = '') => String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const placeholderConfig = () => {
    const c = window.JD_CONFIG || {};
    return !c.SUPABASE_URL || !c.SUPABASE_ANON_KEY || c.SUPABASE_URL.includes('YOUR-PROJECT') || c.SUPABASE_ANON_KEY.includes('YOUR_');
  };

  const CATEGORY_SEED = [
    ['poty','Photo Of The Year','Photo Of The Year','CREATIVE'],
    ['quit-game','진짜 넌 접어라상','Give Up The Game Award','PERFORMANCE'],
    ['black-cow','Best Black Cow상','Best Black Cow Award','PERSONAL'],
    ['best-couple','Best Couple상','Best Couple Award','PERSONAL'],
    ['license-master','자격증 마스터상','Certification Master Award','PERFORMANCE'],
    ['circuit-master','회로 마스터상','Circuit Master Award','TECHNICAL'],
    ['broken-circuit','고장난 회로상','Broken Circuit Award','SPECIAL'],
    ['grand-prize','대상','Grand Prize','SPECIAL']
  ];

  const state = {
    route: 'home', user: null, isAdmin: false, isSuperAdmin: false, adminVotes: [], awards: [], nominees: [], votes: [], winners: [],
    results: {}, selectedAward: null, nomineeFilter: 'all', editingNominee: null,
    client: null, configured: false, loading: false
  };

  const awardDescriptions = {
    'poty': '한 해 동안 전평에서 가장 인상적인 사진을 선정하는 부문입니다.',
    'quit-game': '게임에서 기억에 남는 실수와 아쉬운 플레이를 보여준 인물을 위한 부문입니다.',
    'black-cow': '전평에서 가장 흑우다운 모습을 보여준 인물을 선정하는 부문입니다.',
    'best-couple': '한 해 동안 가장 좋은 호흡과 케미를 보여준 두 사람을 선정하는 부문입니다.',
    'license-master': '자격증 취득과 시험 준비에 꾸준히 도전해 성과를 보여준 인물을 기리는 부문입니다.',
    'circuit-master': '전자회로 분야의 이해도와 실습 역량에서 두각을 나타낸 인물을 기리는 부문입니다.',
    'broken-circuit': '한 해 동안 납땜 실습 및 전자회로 제작 과정에서 뛰어난(?) 파괴력을 선보이며 기판 손상, 부품 파손, 납땜 불량 등 각종 회로 사고를 일으킨 인물에게 수여하는 상이다. ',
    'grand-prize': '한 해 동안 전평을 대표할 만한 활약과 존재감을 보여준 최고의 인물에게 수여하는 대상입니다.'
  };

  const seedAwards = CATEGORY_SEED.map((c, i) => ({
    id: `demo-${c[0]}`, slug: c[0], name_ko: c[1], name_en: c[2], category_group: c[3],
    sort_order: i + 1, description: awardDescriptions[c[0]] || '전평도르의 한 해를 돌아보며 기억에 남는 활약과 순간을 기리는 시상 부문입니다.',
    is_active: true, voting_enabled: false, results_public: false
  }));

  function notify(message, error = false) {
    const box = $('#notice');
    box.textContent = message;
    box.classList.toggle('error', error);
    box.classList.remove('hidden');
    window.clearTimeout(notify.timer);
    notify.timer = window.setTimeout(() => box.classList.add('hidden'), 5200);
  }

  function currentAwards() { return state.awards.length ? state.awards : seedAwards; }
  function awardById(id) { return currentAwards().find(a => a.id === id); }
  function nomineesFor(awardId) { return state.nominees.filter(n => n.award_id === awardId && n.is_active !== false); }
  function hasVoted(awardId) { return state.votes.some(v => v.award_id === awardId); }
  function awardOpen(award) {
    if (!award || !award.voting_enabled) return false;
    const now = Date.now();
    if (award.voting_opens_at && new Date(award.voting_opens_at).getTime() > now) return false;
    if (award.voting_closes_at && new Date(award.voting_closes_at).getTime() < now) return false;
    return true;
  }

  async function init() {
    state.configured = !placeholderConfig() && !!window.supabase;
    if (state.configured) {
      state.client = window.supabase.createClient(window.JD_CONFIG.SUPABASE_URL, window.JD_CONFIG.SUPABASE_ANON_KEY, {
        auth: { flowType: 'pkce', autoRefreshToken: true, persistSession: true, detectSessionInUrl: true }
      });
      const { data: { session } } = await state.client.auth.getSession();
      state.user = session?.user || null;
      await refreshData();
      state.client.auth.onAuthStateChange(async (_event, sessionNow) => {
        state.user = sessionNow?.user || null;
        await refreshData();
        render();
      });
    } else {
      state.awards = seedAwards;
    }
    bindGlobalEvents();
    const hash = location.hash.replace('#', '');
    if (['home','awards','nominees','voting','ranking','history','about','admin'].includes(hash)) state.route = hash;
    render();
    updateCountdown();
    window.setInterval(updateCountdown, 1000);
    if (!state.configured) notify('미리보기 모드입니다. Supabase 설정을 완료하면 회원가입·후보자·투표 기능이 활성화됩니다.');
  }

  async function refreshData() {
    if (!state.client) return;
    const c = state.client;
    const [awardsRes, nomineesRes, votesRes, winnersRes, adminRes, superAdminRes] = await Promise.all([
      c.from('awards').select('*').order('sort_order'),
      c.from('nominees').select('*').order('created_at', { ascending: false }),
      state.user ? c.from('votes').select('id, award_id, nominee_id, created_at').eq('user_id', state.user.id) : Promise.resolve({data: []}),
      c.from('winners').select('*, awards(name_ko, name_en), nominees(name, alias, photo_url)').order('announced_at', {ascending:false}),
      state.user ? c.rpc('is_current_user_admin') : Promise.resolve({data: false}),
      state.user ? c.rpc('is_current_user_super_admin') : Promise.resolve({data: false})
    ]);
    if (!awardsRes.error && awardsRes.data?.length) state.awards = awardsRes.data;
    else if (!state.awards.length) state.awards = seedAwards;
    if (!nomineesRes.error) state.nominees = nomineesRes.data || [];
    if (!votesRes.error) state.votes = votesRes.data || [];
    if (!winnersRes.error) state.winners = winnersRes.data || [];
    state.isAdmin = adminRes.data === true;
    state.isSuperAdmin = superAdminRes.data === true;
    if (state.isSuperAdmin) {
      const { data: adminVotes, error: adminVotesError } = await c.rpc('get_votes_for_super_admin');
      if (!adminVotesError) state.adminVotes = adminVotes || [];
    } else { state.adminVotes = []; }
    if (!state.selectedAward || !currentAwards().some(a => a.id === state.selectedAward)) state.selectedAward = currentAwards()[0]?.id || null;
  }

  async function loadResults() {
    if (!state.client) return;
    const awards = currentAwards();
    const entries = await Promise.all(awards.map(async award => {
      const { data, error } = await state.client.rpc('get_award_results', { p_award_id: award.id });
      return [award.id, error ? [] : (data || [])];
    }));
    state.results = Object.fromEntries(entries);
  }

  function bindGlobalEvents() {
    document.addEventListener('click', async event => {
      const routeLink = event.target.closest('[data-route]');
      if (routeLink) {
        event.preventDefault();
        navigate(routeLink.dataset.route);
        $('#mainNav').classList.remove('open');
        return;
      }
      if (event.target.closest('#openAuth')) { openAuth('login'); return; }
      if (event.target.closest('#headerVote')) { navigate('voting'); return; }
      if (event.target.closest('#logoutButton')) {
        if (state.client) { await state.client.auth.signOut(); notify('로그아웃되었습니다.'); }
        return;
      }
      if (event.target.closest('#menuToggle')) { $('#mainNav').classList.toggle('open'); return; }
      if (event.target.closest('#kakaoLoginButton')) { await signInWithKakao(); return; }
      if (event.target.closest('#linkKakaoButton')) { await linkKakaoAccount(); return; }
      if (event.target.closest('#legacyLoginToggle')) { $('#legacyLoginPanel').classList.toggle('hidden'); return; }
      const filter = event.target.closest('[data-filter]');
      if (filter) { state.nomineeFilter = filter.dataset.filter; render(); return; }
      const selectAward = event.target.closest('[data-select-award]');
      if (selectAward) { state.selectedAward = selectAward.dataset.selectAward; render(); return; }
      const voteButton = event.target.closest('[data-vote-nominee]');
      if (voteButton) { openVoteConfirm(voteButton.dataset.awardId, voteButton.dataset.voteNominee); return; }
      if (event.target.closest('#confirmVote')) { await submitVote(); return; }
      const changeVote = event.target.closest('[data-change-vote]');
      if (changeVote) { await administerVote(changeVote.dataset.changeVote, changeVote.dataset.newNominee || null); return; }
      const edit = event.target.closest('[data-edit-nominee]');
      if (edit) { state.editingNominee = state.nominees.find(n => n.id === edit.dataset.editNominee) || null; render(); return; }
      const deactivate = event.target.closest('[data-deactivate-nominee]');
      if (deactivate) { await deactivateNominee(deactivate.dataset.deactivateNominee); return; }
      if (event.target.closest('#cancelNomineeEdit')) { state.editingNominee = null; render(); return; }
      const toggle = event.target.closest('[data-award-toggle]');
      if (toggle) { await updateAward(toggle.dataset.awardToggle, toggle.dataset.field, toggle.checked); return; }
      if (event.target.closest('#cancelVote')) { $('#voteDialog').close(); return; }
      if (event.target.closest('#resetNomineeForm')) { state.editingNominee = null; render(); return; }
    });

    document.addEventListener('submit', async event => {
      if (event.target.id === 'legacyLoginForm') { event.preventDefault(); await submitLegacyLogin(event.target); }
      if (event.target.id === 'nomineeForm') { event.preventDefault(); await saveNominee(event.target); }
      if (event.target.id === 'winnerForm') { event.preventDefault(); await saveWinner(event.target); }
    });
  }

  function navigate(route) {
    if (!['home','awards','nominees','voting','ranking','history','about','admin'].includes(route)) route = 'home';
    state.route = route;
    if (route === 'ranking') loadResults().then(render);
    location.hash = route;
    render();
    window.scrollTo({top:0,behavior:'smooth'});
  }

  function render() {
    $$('.nav-link').forEach(a => a.classList.toggle('active', a.dataset.route === state.route));
    const actions = $('#headerActions');
    if (state.user) {
      const display = state.user.user_metadata?.nickname || state.user.user_metadata?.full_name || state.user.email?.split('@')[0] || '회원';
      const hasKakao = (state.user.identities || []).some(identity => identity.provider === 'kakao');
      actions.innerHTML = `<span class="text-button">${esc(display)}</span>${!hasKakao ? '<button class="button button-outline button-small" id="linkKakaoButton">카카오 연결</button>' : '<span class="auth-provider-badge">KAKAO</span>'}${state.isAdmin ? '<button class="button button-outline button-small" data-route="admin">ADMIN</button>' : ''}<button class="button button-outline button-small" id="logoutButton">로그아웃</button><button class="button button-gold button-small" id="headerVote">투표 참여</button>`;
    } else {
      actions.innerHTML = `<button class="text-button" id="openAuth">로그인</button><button class="button button-gold button-small" id="headerVote">투표 참여</button>`;
    }
    const views = {
      home: renderHome, awards: renderAwards, nominees: renderNominees, voting: renderVoting,
      ranking: renderRanking, history: renderHistory, about: renderAbout, admin: renderAdmin
    };
    $('#appMain').innerHTML = (views[state.route] || renderHome)();
    if (state.route === 'admin' && state.isAdmin) bindAdminPreview();
  }

  function pageHero(kicker, title, description) {
    return `<section class="page-hero"><div class="container"><span class="eyebrow">${kicker}</span><h1>${title}</h1><p>${description}</p></div></section>`;
  }

  function awardCard(award, index) {
    const groupNames = { PERSONAL: '인물 부문', PERFORMANCE: '활약 부문', CREATIVE: '문화·기록 부문', SPECIAL: '특별 부문' };
    return `<article class="award-card"><div class="award-card-top"><span class="award-number">${String(index+1).padStart(2,'0')}</span><span class="award-group">${groupNames[award.category_group] || '시상 부문'}</span></div><h3>${esc(award.name_ko)}</h3><div class="award-card-bottom"><span>${esc(award.name_en || '')}</span><span class="candidate-count">후보 ${nomineesFor(award.id).length}명</span></div></article>`;
  }

  function updateCountdown() {
    const target = new Date('2026-12-27T22:00:00+09:00').getTime();
    const remaining = Math.max(0, target - Date.now());
    const values = {
      days: Math.floor(remaining / 86400000),
      hours: Math.floor((remaining % 86400000) / 3600000),
      minutes: Math.floor((remaining % 3600000) / 60000),
      seconds: Math.floor((remaining % 60000) / 1000)
    };
    Object.entries(values).forEach(([unit, value]) => {
      const node = document.querySelector(`[data-countdown="${unit}"]`);
      if (node) node.textContent = String(value).padStart(2, '0');
    });
    const heading = document.querySelector('.countdown-heading span:first-child');
    if (heading && remaining === 0) heading.textContent = 'THE CEREMONY IS TODAY';
  }

  function renderHome() {
    const awards = currentAwards().filter(a => a.is_active !== false);
    return `
      <section class="hero">
        <div class="container hero-layout">
          <div class="hero-copy">
            <div class="hero-kicker"><span></span> JEONPYEONG D'OR · 2027</div>
            <h1>올해를 빛낸 순간<br><em>그 영광의 주인공을 만나는 자리</em></h1>
            <p class="hero-description">전자과 구성원이 직접 후보를 살펴보고 한 표를 남기는 연말 시상식, 전평도르입니다.</p>
            <div class="hero-actions"><a class="button button-dark" href="#voting" data-route="voting">투표하러 가기 <b>↗</b></a><a class="plain-link" href="#nominees" data-route="nominees">후보자 먼저 보기 <b>→</b></a></div>
            <div class="hero-facts"><div><strong>${String(awards.length).padStart(2,'0')}</strong><span>시상 부문</span></div><div><strong>${state.nominees.length}</strong><span>등록 후보자</span></div><div><strong>1회</strong><span>부문별 투표</span></div></div>
          </div>
          <aside class="hero-poster" aria-label="전평도르 2027 포스터">
            <div class="poster-top"><span>THE ANNUAL AWARDS</span><span>VOL. 01 / 2027</span></div>
            <div class="poster-seal"><span>J</span><i>✳</i><span>D</span></div>
            <div class="poster-title">JEON<br>PYEONG<br><em>D'OR</em></div>
            <div class="poster-countdown" aria-label="전평도르 시상식까지 남은 시간">
              <div class="countdown-heading"><span>THE CEREMONY BEGINS IN</span><span>27 DEC 2027</span></div>
              <div class="countdown-units">
                <div><strong data-countdown="days">09</strong><span>DAYS</span></div>
                <b>:</b>
                <div><strong data-countdown="hours">00</strong><span>HOURS</span></div>
                <b>:</b>
                <div><strong data-countdown="minutes">00</strong><span>MINUTES</span></div>
                <b>:</b>
                <div><strong data-countdown="seconds">00</strong><span>SECONDS</span></div>
              </div>
            </div>
            <div class="poster-bottom"><span>ELECTRONICS DEPARTMENT</span><span>2027</span></div>
          </aside>
        </div>
      </section>
      <section class="intro-line"><div class="container intro-line-inner"><p>한 해 동안의 이야기, <strong>여덟 개의 시상 부문</strong>으로 정리합니다.</p><span>2027 · 전평도르 선정위원회</span></div></section>
      <section class="section home-awards"><div class="container"><div class="section-head"><div><span class="eyebrow">THE CATEGORIES</span><h2>올해의 시상 부문</h2><p>전평도르에서 진행하는 공식 시상 부문입니다.</p></div><a class="plain-link" href="#awards" data-route="awards">전체 부문 보기 <b>→</b></a></div><div class="award-grid">${awards.slice(0,6).map(awardCard).join('')}</div></div></section>
      <section class="vote-callout"><div class="container vote-callout-inner"><div><span class="eyebrow">TAKE PART</span><h2>후보자를 확인하고<br>직접 한 표를 남겨주세요.</h2><p>로그인한 회원은 각 시상 부문에 한 번씩 투표할 수 있습니다.</p></div><a class="button button-light" href="#voting" data-route="voting">투표 참여하기 <b>↗</b></a></div></section>
    `;
  }

  function renderAwards() {
    const awards = currentAwards().filter(a => a.is_active !== false);
    return `${pageHero('2027 JEONPYEONG D’OR','시상 부문','한 해 동안 전평을 빛낸 8개 시상 부문입니다.')}<section class="section"><div class="container"><div class="award-grid">${awards.map(awardCard).join('')}</div><div class="disclaimer">각 부문의 후보자와 투표 가능 여부는 선정위원회가 관리합니다. 투표는 로그인한 계정으로 부문별 1회 참여할 수 있습니다.</div></div></section>`;
  }

  function nomineeCard(n, showVote = false) {
    const award = awardById(n.award_id);
    const photo = n.photo_url ? `<img src="${esc(n.photo_url)}" alt="${esc(n.name)} 후보자 사진" loading="lazy">` : `<span class="nominee-placeholder">${esc((n.name || '?').slice(0,1))}</span>`;
    return `<article class="nominee-card"><div class="nominee-photo ${award?.slug === 'poty' ? 'poty-photo' : ''}">${photo}</div><div class="nominee-info"><span class="eyebrow">${esc(award?.name_ko || 'NOMINEE')}</span><h3>${esc(n.name)}${n.alias ? ` <small>(${esc(n.alias)})</small>` : ''}</h3><p>${esc(n.description || '공식 후보자')}</p>${showVote ? `<div class="nominee-actions"><button class="button button-outline button-small" data-vote-nominee="${n.id}" data-award-id="${n.award_id}">이 후보에게 투표</button></div>` : ''}</div></article>`;
  }

  function renderNominees() {
    const awards = currentAwards().filter(a => a.is_active !== false);
    const chosen = state.nomineeFilter === 'all' ? state.nominees.filter(n => n.is_active !== false) : nomineesFor(state.nomineeFilter);
    const chips = `<button class="filter-chip ${state.nomineeFilter==='all'?'active':''}" data-filter="all">전체 후보자</button>` + awards.map(a => `<button class="filter-chip ${state.nomineeFilter===a.id?'active':''}" data-filter="${a.id}">${esc(a.name_ko)}</button>`).join('');
    return `${pageHero('2027 JEONPYEONG D’OR','후보자','각 부문에 등록된 후보자와 소개를 확인할 수 있습니다.')}<section class="section"><div class="container"><div class="filters">${chips}</div>${chosen.length ? `<div class="nominee-grid">${chosen.map(n => nomineeCard(n)).join('')}</div>` : `<div class="empty-state"><strong>아직 등록된 후보자가 없습니다.</strong><p>선정위원회가 후보자를 등록하면 이곳에 공개됩니다.</p></div>`}</div></section>`;
  }

  function renderVoting() {
    const awards = currentAwards().filter(a => a.is_active !== false);
    if (!state.configured) return `${pageHero('2027 JEONPYEONG D’OR','투표하기','로그인한 회원은 각 부문에서 한 명의 후보자에게 투표할 수 있습니다.')}<section class="section"><div class="container"><div class="empty-state"><strong>투표 시스템 연결 전입니다.</strong><p>config.js에 Supabase URL과 publishable/anon key를 입력하고 SQL 설정을 완료하면 투표가 활성화됩니다.</p></div></div></section>`;
    if (!state.user) return `${pageHero('2027 JEONPYEONG D’OR','투표하기','투표에 참여하려면 먼저 로그인해 주세요.')}<section class="section"><div class="container"><div class="empty-state"><strong>투표하려면 로그인이 필요합니다.</strong><p>계정당 부문별 1회 투표가 데이터베이스에서 확인됩니다.</p><button class="button button-gold" id="openAuth" style="margin-top:18px">로그인 / 회원가입</button></div></div></section>`;
    const selected = awardById(state.selectedAward) || awards[0];
    const candidates = selected ? nomineesFor(selected.id) : [];
    const voted = selected && hasVoted(selected.id);
    const open = selected && awardOpen(selected);
    const sidebar = awards.map(a => `<button class="award-select ${selected?.id===a.id?'active':''}" data-select-award="${a.id}">${esc(a.name_ko)} <small>${hasVoted(a.id)?'완료':'›'}</small></button>`).join('');
    return `${pageHero('2027 JEONPYEONG D’OR','투표하기','각 부문에서 한 명을 선택해 주세요. 제출한 표는 같은 부문에서 다시 변경할 수 없습니다.')}<section class="section"><div class="container"><div class="vote-layout"><aside class="vote-sidebar"><h3>SELECT A CATEGORY</h3><div class="vote-sidebar-list">${sidebar}</div></aside><div class="vote-content">${selected ? `<span class="eyebrow">${selected.voting_enabled ? (open?'VOTING OPEN':'VOTING CLOSED') : 'VOTING NOT OPEN'}</span><h2>${esc(selected.name_ko)}</h2><div class="award-description"><span class="eyebrow">ABOUT THIS AWARD</span><p>${esc(awardDescriptions[selected.slug] || selected.description || '후보자를 선택하고 투표를 완료하세요.')}</p></div>${voted?'<div class="voted-banner">✓ 이 부문의 투표를 이미 완료했습니다. 소중한 한 표가 정상적으로 접수되었습니다.</div>':''}${!voted && !open?'<div class="empty-state" style="padding:20px;margin-bottom:15px"><strong>현재 투표할 수 없는 부문입니다.</strong><p>투표 시작 및 종료 일정은 선정위원회가 관리합니다.</p></div>':''}${candidates.length?`<div class="vote-candidate-grid">${candidates.map(n=>`<button class="vote-candidate" data-vote-nominee="${n.id}" data-award-id="${selected.id}" ${voted||!open?'disabled':''}><div class="nominee-photo ${selected.slug === 'poty' ? 'poty-photo' : ''}">${n.photo_url?`<img src="${esc(n.photo_url)}" alt="">`:`<span class="nominee-placeholder">${esc((n.name||'?').slice(0,1))}</span>`}</div><div class="candidate-body"><strong>${esc(n.name)}</strong><span>${esc(n.description || n.alias || '공식 후보자')}</span></div></button>`).join('')}</div>`:`<div class="empty-state"><strong>등록된 후보자가 없습니다.</strong><p>후보자가 등록되면 투표할 수 있습니다.</p></div>`}` : '<div class="empty-state"><strong>시상 부문을 불러오지 못했습니다.</strong></div>'}</div></div></div></section>`;
  }

  function renderRanking() {
    const awards = currentAwards().filter(a => a.is_active !== false);
    if (!state.configured) return `${pageHero('2027 JEONPYEONG D’OR','투표 결과','투표 결과는 선정위원회가 공개한 부문에 한해 확인할 수 있습니다.')}<section class="section"><div class="container"><div class="empty-state"><strong>결과 시스템 연결 전입니다.</strong><p>데이터베이스 설정과 결과 공개가 필요합니다.</p></div></div></section>`;
    return `${pageHero('2027 JEONPYEONG D’OR','투표 결과','공개된 부문별 득표 현황입니다.')}<section class="section"><div class="container">${awards.map(a=>{const rows=state.results[a.id]; if(!a.results_public) return `<div class="panel" style="margin-bottom:12px"><span class="eyebrow">RESULTS NOT YET PUBLISHED</span><h3 style="margin:8px 0 0">${esc(a.name_ko)}</h3><p style="font-size:10px;color:#928c81;margin-bottom:0">투표 결과는 선정위원회가 공개한 후 확인할 수 있습니다.</p></div>`; if(!rows) return ''; const max=Math.max(1,...rows.map(r=>Number(r.vote_count)||0)); return `<div class="panel" style="margin-bottom:14px"><span class="eyebrow">OFFICIAL RESULTS</span><h3 style="margin:8px 0 14px">${esc(a.name_ko)}</h3>${rows.length?`<div class="ranking-list">${rows.map((r,i)=>`<div class="ranking-item"><div class="rank-number">${String(i+1).padStart(2,'0')}</div><div class="rank-name"><strong>${esc(r.nominee_name)}</strong><span>${esc(r.alias || 'OFFICIAL NOMINEE')}</span></div><div class="rank-bar"><span style="width:${Math.round((Number(r.vote_count)||0)/max*100)}%"></span></div><div class="rank-count">${Number(r.vote_count)||0}표</div></div>`).join('')}</div>`:'<p style="color:#928c81;font-size:11px">아직 집계된 표가 없습니다.</p>'}</div>`;}).join('')}</div></section>`;
  }

  function renderHistory() {
    const winners = state.winners || [];
    return `${pageHero('THE ARCHIVE','역대 수상','전평도르에서 발표한 역대 수상 기록입니다.')}<section class="section"><div class="container">${winners.length?`<div class="history-grid">${winners.map(w=>`<article class="history-card"><div class="history-year">${new Date(w.announced_at || Date.now()).getFullYear()}</div><span class="eyebrow">${esc(w.awards?.name_en || 'JEONPYEONG D’OR')}</span><h3>${esc(w.awards?.name_ko || '')}</h3><p>${esc(w.nominees?.name || '수상자 미등록')}${w.nominees?.alias?` · ${esc(w.nominees.alias)}`:''}</p></article>`).join('')}</div>`:`<div class="empty-state"><strong>아직 공개된 수상 기록이 없습니다.</strong><p>첫 번째 전평도르 수상자가 발표되면 이곳에 기록됩니다.</p></div>`}</div></section>`;
  }

  function renderAbout() {
    return `${pageHero('ABOUT THE AWARD','전평도르 소개','전자과 구성원이 함께 만드는 연말 시상 프로젝트입니다.')}<section class="section"><div class="container about-grid"><article class="about-copy"><span class="eyebrow">OUR STORY</span><h2>THE GOLDEN AWARD<br>OF ELECTRONICS</h2><p>전평도르는 전자과 구성원이 한 해 동안 기억에 남은 인물과 순간을 돌아보는 자체 시상 프로젝트입니다. 후보자를 확인하고 부문별 투표에 참여할 수 있습니다.</p><p>후보자 등록, 투표, 결과 공개 및 수상자 기록은 전평도르 선정위원회가 관리합니다.</p></article><aside class="about-stat"><div><strong>18</strong><span>OFFICIAL CATEGORIES</span></div><div><strong>1</strong><span>VOTE PER CATEGORY</span></div><div><strong>2027</strong><span>INAUGURAL SEASON</span></div><div><strong>JD</strong><span>SELECTION COMMITTEE</span></div></aside></div></section>`;
  }

  function renderAdmin() {
    if (!state.configured) return `${pageHero('SELECTION COMMITTEE','관리자','관리자 기능을 사용하려면 Supabase 설정이 필요합니다.')}<section class="section"><div class="container"><div class="empty-state"><strong>Supabase 연결 전입니다.</strong><p>설정 및 관리자 계정 등록 후 관리자 페이지를 사용할 수 있습니다.</p></div></section>`;
    if (!state.user) return `${pageHero('SELECTION COMMITTEE','관리자','관리자 전용 페이지입니다.')}<section class="section"><div class="container"><div class="empty-state"><strong>로그인이 필요합니다.</strong><p>관리자 계정으로 로그인하세요.</p><button class="button button-gold" id="openAuth" style="margin-top:18px">로그인</button></div></section>`;
    if (!state.isAdmin) return `${pageHero('SELECTION COMMITTEE','관리자','관리자 전용 페이지입니다.')}<section class="section"><div class="container"><div class="empty-state"><strong>관리자 권한이 없습니다.</strong><p>전평도르 선정위원회 관리자에게 권한을 요청하세요.</p></div></section>`;

    // 시상식 종료 후 관리자 화면을 간소화합니다.
    // 후보자/수상자 관리 UI와 투표 변경 UI만 숨기며, Supabase 데이터는 수정하거나 삭제하지 않습니다.
    return `${pageHero('SELECTION COMMITTEE','관리자','시상식 운영 현황과 공개 설정을 관리합니다.')}<section class="section"><div class="container"><div class="admin-metrics"><div class="metric"><strong>ONLINE</strong><span>ADMIN SESSION</span></div><div class="metric"><strong>${currentAwards().length}</strong><span>AWARD CATEGORIES</span></div></div><section class="panel"><h3>시상 부문 공개 설정</h3><p class="form-help">후보자, 투표 기록 및 역대 수상자 데이터는 그대로 보존됩니다. 아래 스위치는 투표 및 결과의 공개 여부만 제어합니다.</p><div>${currentAwards().map(a=>`<div class="admin-award-row"><div><strong>${esc(a.name_ko)}</strong></div><label style="display:flex;align-items:center;gap:10px;font-size:9px;color:#a59c8c"><input class="toggle" type="checkbox" data-award-toggle="${a.id}" data-field="voting_enabled" ${a.voting_enabled?'checked':''}> 투표</label><label style="display:flex;align-items:center;gap:10px;font-size:9px;color:#a59c8c"><input class="toggle" type="checkbox" data-award-toggle="${a.id}" data-field="results_public" ${a.results_public?'checked':''}> 결과</label></div>`).join('')}</div></section><div class="disclaimer" style="margin-top:16px">시상식 종료 후 후보자 등록·수정·관리 및 투표 변경 기능은 관리자 화면에서 숨겨져 있습니다. 기존 투표 결과와 역대 수상자 기록은 변경되지 않았습니다.</div></div></section>`;
  }

  function openAuth() {
    if (!state.configured) { notify('Supabase 연결 후 로그인을 사용할 수 있습니다.', true); return; }
    $('#legacyLoginPanel').classList.add('hidden');
    $('#authDialog').showModal();
  }

  function getOAuthRedirectUrl() {
    // GitHub Pages의 저장소 경로를 포함한 현재 페이지로 돌아오도록 설정합니다.
    return window.location.origin + window.location.pathname;
  }

  async function signInWithKakao() {
    if (!state.client) return;
    const button = $('#kakaoLoginButton');
    if (button) { button.disabled = true; button.textContent = '카카오로 이동 중…'; }
    try {
      const { error } = await state.client.auth.signInWithOAuth({
        provider: 'kakao',
        options: { redirectTo: getOAuthRedirectUrl() }
      });
      if (error) throw error;
    } catch (error) {
      notify(`카카오 로그인에 실패했습니다: ${error.message || '알 수 없는 오류'}`, true);
      if (button) { button.disabled = false; button.textContent = '카카오톡으로 로그인'; }
    }
  }

  async function linkKakaoAccount() {
    if (!state.client || !state.user) {
      notify('기존 계정으로 먼저 로그인해 주세요.', true);
      return;
    }
    const identities = state.user.identities || [];
    if (identities.some(identity => identity.provider === 'kakao')) {
      notify('이미 카카오 계정이 연결되어 있습니다.');
      return;
    }
    const button = $('#linkKakaoButton');
    if (button) { button.disabled = true; button.textContent = '연결 준비 중…'; }
    try {
      const { error } = await state.client.auth.linkIdentity({
        provider: 'kakao',
        options: { redirectTo: getOAuthRedirectUrl() }
      });
      if (error) throw error;
    } catch (error) {
      const message = error.message || '알 수 없는 오류';
      if (/manual.*link|link.*disabled/i.test(message)) {
        notify('Supabase에서 수동 Identity Linking을 활성화해야 합니다. 설정 안내를 확인해 주세요.', true);
      } else {
        notify(`카카오 계정 연결에 실패했습니다: ${message}`, true);
      }
      if (button) { button.disabled = false; button.textContent = '카카오 연결'; }
    }
  }

  async function submitLegacyLogin(form) {
    if (!state.client) return;
    const fd = new FormData(form);
    const email = String(fd.get('email') || '').trim();
    const password = String(fd.get('password') || '');
    const submit = $('#legacyLoginSubmit');
    submit.disabled = true;
    try {
      const { error } = await state.client.auth.signInWithPassword({ email, password });
      if (error) throw error;
      $('#authDialog').close();
      notify('기존 계정으로 로그인되었습니다. 상단의 ‘카카오 연결’을 눌러 계정을 연결해 주세요.');
    } catch (error) {
      notify(error.message || '기존 계정 로그인에 실패했습니다.', true);
    } finally {
      submit.disabled = false;
    }
  }

  function openVoteConfirm(awardId, nomineeId) {
    const award = awardById(awardId);
    const nominee = state.nominees.find(n=>n.id===nomineeId);
    if (!state.user) { openAuth('login'); return; }
    if (!award || !nominee) return;
    if (!awardOpen(award)) { notify('현재 투표할 수 없는 부문입니다.', true); return; }
    if (hasVoted(awardId)) { notify('이미 해당 부문에 투표했습니다.', true); return; }
    $('#voteConfirmContent').innerHTML = `<span class="eyebrow">FINAL CONFIRMATION</span><h2>투표를 확정하시겠습니까?</h2><p>선택한 후보자와 부문을 확인하세요. 제출 후에는 동일 부문에 다시 투표할 수 없습니다.</p><div class="vote-choice"><span>${esc(award.name_ko)}</span><strong>${esc(nominee.name)}</strong></div><div class="modal-actions"><button class="button button-gold" id="confirmVote" data-award-id="${awardId}" data-nominee-id="${nomineeId}">투표 확정</button><button class="button button-outline" id="cancelVote">취소</button></div>`;
    $('#voteDialog').showModal();
  }

  async function submitVote() {
    const btn = $('#confirmVote');
    if (!btn || !state.client || !state.user) return;
    btn.disabled = true; btn.textContent = '접수 중…';
    const { data, error } = await state.client.rpc('cast_vote', { p_award_id: btn.dataset.awardId, p_nominee_id: btn.dataset.nomineeId });
    if (error) {
      notify(error.message?.includes('already') || error.message?.includes('중복') ? '이미 투표한 부문입니다.' : (error.message || '투표 접수에 실패했습니다.'), true);
      btn.disabled = false; btn.textContent = '투표 확정';
      return;
    }
    $('#voteDialog').close();
    await refreshData(); render();
    notify('투표가 정상적으로 접수되었습니다. 소중한 한 표에 감사드립니다.');
  }

  async function updateAward(awardId, field, value) {
    if (!state.client || !state.isAdmin || !['voting_enabled','results_public'].includes(field)) return;
    const { error } = await state.client.from('awards').update({[field]:value}).eq('id',awardId);
    if (error) { notify(error.message, true); await refreshData(); render(); return; }
    await refreshData(); render();
    notify(field === 'voting_enabled' ? (value?'투표를 활성화했습니다.':'투표를 비활성화했습니다.') : (value?'결과를 공개했습니다.':'결과 공개를 해제했습니다.'));
  }

  async function administerVote(voteId, newNomineeId) {
    if (!state.client || !state.isSuperAdmin) { notify('최고 관리자만 투표를 변경할 수 있습니다.', true); return; }
    const vote = state.adminVotes.find(v => v.vote_id === voteId);
    if (!vote) { notify('투표 기록을 찾을 수 없습니다. 새로고침해 주세요.', true); return; }
    const select = document.getElementById(`newNominee-${voteId}`);
    const nomineeId = newNomineeId === null ? null : (select?.value || null);
    const isCancel = nomineeId === null;
    const target = state.nominees.find(n => n.id === nomineeId);
    const description = isCancel
      ? `${vote.voter_email} 회원의 '${vote.award_name}' 투표를 취소할까요? 취소 후 해당 회원은 투표가 열려 있는 동안 다시 투표할 수 있습니다.`
      : `${vote.voter_email} 회원의 '${vote.award_name}' 투표를 '${target?.name || ''}' 후보로 변경할까요?`;
    if (!confirm(description)) return;
    const { data, error } = await state.client.rpc('manage_vote_as_super_admin', {
      p_vote_id: voteId,
      p_new_nominee_id: nomineeId
    });
    if (error) { notify(error.message || '투표 변경에 실패했습니다.', true); return; }
    await refreshData(); render();
    notify(data === 'cancelled' ? '투표를 취소했습니다. 변경 이력이 저장되었습니다.' : '투표를 변경했습니다. 변경 이력이 저장되었습니다.');
  }

  async function saveNominee(form) {
    if (!state.client || !state.isAdmin) return;
    const fd = new FormData(form);
    const id = String(fd.get('nomineeId')||'');
    const payload = {
      award_id: String(fd.get('awardId')),
      name: String(fd.get('name')||'').trim(),
      alias: String(fd.get('alias')||'').trim() || null,
      description: String(fd.get('description')||'').trim() || null,
      is_active: true
    };
    if (!payload.name) { notify('후보자 이름을 입력하세요.', true); return; }
    const photo = fd.get('photo');
    try {
      if (photo && photo.size) {
        if (photo.size > 5 * 1024 * 1024) throw new Error('사진은 5MB 이하로 등록하세요.');
        const ext = (photo.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g,'') || 'jpg';
        const path = `${payload.award_id}/${crypto.randomUUID()}.${ext}`;
        const { error: uploadError } = await state.client.storage.from('nominee-photos').upload(path, photo, { contentType: photo.type, upsert: false });
        if (uploadError) throw uploadError;
        payload.photo_url = state.client.storage.from('nominee-photos').getPublicUrl(path).data.publicUrl;
      }
      const response = id
        ? await state.client.from('nominees').update(payload).eq('id',id)
        : await state.client.from('nominees').insert(payload);
      if (response.error) throw response.error;
      state.editingNominee = null;
      await refreshData(); render();
      notify(id?'후보자 정보를 수정했습니다.':'후보자를 등록했습니다.');
    } catch(error) { notify(error.message || '후보자 저장에 실패했습니다.', true); }
  }

  async function deactivateNominee(id) {
    if (!state.client || !state.isAdmin || !confirm('이 후보자를 공개 목록에서 숨길까요? 기존 투표 기록은 보존됩니다.')) return;
    const { error } = await state.client.from('nominees').update({is_active:false}).eq('id',id);
    if (error) { notify(error.message, true); return; }
    await refreshData(); render(); notify('후보자를 비공개 처리했습니다.');
  }

  async function saveWinner(form) {
    if (!state.client || !state.isAdmin) return;
    const fd = new FormData(form);
    const payload = {
      season: Number(fd.get('season')),
      award_id: String(fd.get('awardId')),
      nominee_id: String(fd.get('nomineeId')),
      note: String(fd.get('note') || '').trim() || null,
      announced_at: new Date().toISOString()
    };
    const nominee = state.nominees.find(n => n.id === payload.nominee_id);
    if (!nominee || nominee.award_id !== payload.award_id) { notify('선택한 후보자가 해당 부문에 등록되어 있지 않습니다.', true); return; }
    const { error } = await state.client.from('winners').upsert(payload, { onConflict: 'season,award_id' });
    if (error) { notify(error.message || '수상자 등록에 실패했습니다.', true); return; }
    await refreshData(); render(); notify('최종 수상자를 등록했습니다.');
  }

  function bindAdminPreview() {
    // Admin interactions are delegated globally; this hook is reserved for future enhancements.
  }

  init().catch(error => { console.error(error); notify('사이트를 초기화하는 중 오류가 발생했습니다.', true); });
})();
