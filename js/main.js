// ============================================
// PORTFOLIO - MAIN JAVASCRIPT
// ============================================

(() => {
    'use strict';

    const root = document.documentElement;
    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const prefersReducedMotion = () => reducedMotionQuery.matches;
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

    const storage = {
        get(key) { try { return localStorage.getItem(key); } catch { return null; } },
        set(key, value) { try { localStorage.setItem(key, value); } catch { /* private mode etc. */ } },
    };

    // ---------- THEME TOGGLE ----------
    // The initial theme is applied by the inline script in <head> (no flash).
    const themeToggle = document.getElementById('themeToggle');

    function applyTheme(theme) {
        root.setAttribute('data-theme', theme);
        if (!themeToggle) return;
        const next = theme === 'dark' ? 'light' : 'dark';
        themeToggle.setAttribute('aria-label', `Switch to ${next} theme`);
        themeToggle.querySelector('i').className = theme === 'dark' ? 'fas fa-sun' : 'fas fa-moon';
    }
    applyTheme(root.getAttribute('data-theme') === 'light' ? 'light' : 'dark');

    themeToggle?.addEventListener('click', () => {
        const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        applyTheme(next);
        storage.set('theme', next);
    });

    // Follow OS theme changes as long as the visitor hasn't picked one explicitly.
    window.matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', (e) => {
        if (!storage.get('theme')) applyTheme(e.matches ? 'light' : 'dark');
    });

    // ---------- BLUEPRINT SHADER GRID (WEBGL) ----------
    initShader(document.getElementById('blueprintShaderGrid'));

    function initShader(canvas) {
        if (!canvas) return;
        const gl = canvas.getContext('webgl', { premultipliedAlpha: false, antialias: false });
        if (!gl) return; // no WebGL: the plain background is fine

        const vertexSrc = `
            attribute vec2 position;
            void main() { gl_Position = vec4(position, 0.0, 1.0); }
        `;
        const fragmentSrc = `
            precision mediump float;
            uniform vec2 u_resolution;
            uniform float u_time;
            uniform float u_scale;
            uniform vec3 u_color;
            uniform vec3 u_glow;

            void main() {
                vec2 uv = gl_FragCoord.xy / u_resolution.xy;
                vec2 pos = gl_FragCoord.xy / u_scale;
                float gridAlpha = 0.0;
                float size = 40.0;
                vec2 offset = vec2(u_time * 15.0);
                vec2 gridPos = mod(pos + offset, size);
                if (gridPos.x < 1.0 || gridPos.y < 1.0) gridAlpha = 0.15;
                vec2 majorGridPos = mod(pos + offset, size * 5.0);
                if (majorGridPos.x < 1.5 || majorGridPos.y < 1.5) gridAlpha = 0.4;

                float scanner = sin(uv.y * 10.0 - u_time * 2.0) * 0.5 + 0.5;
                scanner = pow(scanner, 10.0) * 0.5;
                gridAlpha = min(1.0, gridAlpha + (scanner * 0.8 * step(0.1, gridAlpha)));
                vec3 finalColor = mix(u_color, u_glow, scanner * step(0.1, gridAlpha));
                float mask = smoothstep(0.9, 0.1, distance(uv, vec2(0.5)));
                gl_FragColor = vec4(finalColor, gridAlpha * mask);
            }
        `;

        function compile(src, type) {
            const shader = gl.createShader(type);
            gl.shaderSource(shader, src);
            gl.compileShader(shader);
            if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
                console.warn('Shader compile failed:', gl.getShaderInfoLog(shader));
                return null;
            }
            return shader;
        }

        const vs = compile(vertexSrc, gl.VERTEX_SHADER);
        const fs = compile(fragmentSrc, gl.FRAGMENT_SHADER);
        if (!vs || !fs) return;
        const program = gl.createProgram();
        gl.attachShader(program, vs);
        gl.attachShader(program, fs);
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
        gl.useProgram(program);

        const buffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
        const positionLocation = gl.getAttribLocation(program, 'position');
        gl.enableVertexAttribArray(positionLocation);
        gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);

        const u = {
            resolution: gl.getUniformLocation(program, 'u_resolution'),
            time: gl.getUniformLocation(program, 'u_time'),
            scale: gl.getUniformLocation(program, 'u_scale'),
            color: gl.getUniformLocation(program, 'u_color'),
            glow: gl.getUniformLocation(program, 'u_glow'),
        };

        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.clearColor(0, 0, 0, 0);

        const startTime = performance.now();
        let rafId = null;
        let lastFrame = 0;

        function resize() {
            // Cap the pixel ratio: the grid doesn't need retina resolution and this keeps the GPU cool.
            const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
            canvas.width = Math.round(window.innerWidth * dpr);
            canvas.height = Math.round(window.innerHeight * dpr);
            gl.viewport(0, 0, canvas.width, canvas.height);
            gl.uniform1f(u.scale, dpr);
            if (!rafId) draw(performance.now());
        }

        function draw(now) {
            const dark = root.getAttribute('data-theme') === 'dark';
            if (dark) {
                gl.uniform3f(u.color, 124 / 255, 115 / 255, 255 / 255);
                gl.uniform3f(u.glow, 94 / 255, 221 / 255, 212 / 255);
            } else {
                gl.uniform3f(u.color, 3 / 255, 105 / 255, 161 / 255);
                gl.uniform3f(u.glow, 20 / 255, 184 / 255, 166 / 255);
            }
            gl.uniform2f(u.resolution, canvas.width, canvas.height);
            gl.uniform1f(u.time, prefersReducedMotion() ? 0 : (now - startTime) / 1000);
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.drawArrays(gl.TRIANGLES, 0, 6);
        }

        function loop(now) {
            rafId = null;
            if (document.hidden || prefersReducedMotion()) return;
            // ~30fps on small screens to save battery, full rate elsewhere.
            const minInterval = window.innerWidth < 768 ? 33 : 0;
            if (now - lastFrame >= minInterval) {
                draw(now);
                lastFrame = now;
            }
            rafId = requestAnimationFrame(loop);
        }

        function start() {
            if (!rafId && !document.hidden && !prefersReducedMotion()) rafId = requestAnimationFrame(loop);
        }

        window.addEventListener('resize', resize);
        document.addEventListener('visibilitychange', start);
        reducedMotionQuery.addEventListener?.('change', () => { draw(performance.now()); start(); });
        // Redraw immediately on theme change so the static frame (reduced motion) matches too.
        new MutationObserver(() => draw(performance.now())).observe(root, { attributes: true, attributeFilter: ['data-theme'] });

        resize();
        draw(performance.now());
        start();
    }

    // ---------- CURSOR FOLLOWER & CARD HOVER EFFECTS (fine pointers only) ----------
    const cursor = document.getElementById('cursorFollower');
    if (finePointer && cursor) {
        let mouseX = 0, mouseY = 0, pending = false;
        document.addEventListener('mousemove', (e) => {
            mouseX = e.clientX;
            mouseY = e.clientY;
            if (!pending) {
                pending = true;
                requestAnimationFrame(() => {
                    cursor.classList.add('active');
                    cursor.style.left = `${mouseX}px`;
                    cursor.style.top = `${mouseY}px`;
                    pending = false;
                });
            }
        }, { passive: true });
        document.addEventListener('mouseleave', () => cursor.classList.remove('active'));
        document.addEventListener('mouseover', (e) => {
            cursor.classList.toggle('is-hovering', !!e.target.closest('a, button, input, textarea, .skill-card, .project-card, .learning-card'));
        });
    }

    // Spotlight glow on project cards follows the pointer.
    document.querySelectorAll('.project-card').forEach((card) => {
        card.addEventListener('pointermove', (e) => {
            const rect = card.getBoundingClientRect();
            card.style.setProperty('--mx', `${e.clientX - rect.left}px`);
            card.style.setProperty('--my', `${e.clientY - rect.top}px`);
        });
    });

    // ---------- NAVIGATION ----------
    const navbar = document.getElementById('navbar');
    const hamburger = document.getElementById('hamburger');
    const navMenu = document.getElementById('navMenu');
    const navBackdrop = document.getElementById('navBackdrop');
    const navLinks = [...document.querySelectorAll('.nav-link')];
    const sections = navLinks
        .map((link) => document.getElementById(link.dataset.section))
        .filter(Boolean);

    function setMenu(open, { returnFocus = false } = {}) {
        if (!hamburger || !navMenu) return;
        hamburger.classList.toggle('active', open);
        navMenu.classList.toggle('active', open);
        hamburger.setAttribute('aria-expanded', String(open));
        hamburger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
        document.body.classList.toggle('menu-open', open);
        if (navBackdrop) navBackdrop.hidden = !open;
        if (open) {
            navbar.classList.remove('nav-hidden');
            navMenu.querySelector('a')?.focus({ preventScroll: true });
        } else if (returnFocus) {
            hamburger.focus();
        }
    }
    const menuIsOpen = () => navMenu?.classList.contains('active');

    hamburger?.addEventListener('click', () => setMenu(!menuIsOpen()));
    navBackdrop?.addEventListener('click', () => setMenu(false));
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && menuIsOpen()) setMenu(false, { returnFocus: true });
    });
    // Close the off-canvas menu if the viewport grows past the mobile breakpoint.
    window.matchMedia('(min-width: 901px)').addEventListener?.('change', (e) => { if (e.matches) setMenu(false); });

    function setActiveLink(id) {
        navLinks.forEach((link) => {
            const active = link.dataset.section === id;
            link.classList.toggle('active', active);
            if (active) link.setAttribute('aria-current', 'true');
            else link.removeAttribute('aria-current');
        });
    }

    // ---------- SMOOTH IN-PAGE SCROLL ----------
    function scrollToTarget(target) {
        const navOffset = navbar ? navbar.offsetHeight : 0;
        const top = target.getBoundingClientRect().top + window.scrollY - navOffset - 8;
        window.scrollTo({ top: Math.max(0, top), behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    }

    document.addEventListener('click', (e) => {
        const link = e.target.closest('a[href^="#"]');
        if (!link) return;
        const id = link.getAttribute('href').slice(1);
        const target = id ? document.getElementById(id) : null;
        if (!target) return;
        e.preventDefault();
        if (menuIsOpen()) setMenu(false);
        if (link.classList.contains('nav-link')) setActiveLink(id);
        scrollToTarget(target);
        history.replaceState(null, '', `#${id}`);
        // Move keyboard focus to the section so the next Tab continues from there.
        if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
        target.focus({ preventScroll: true });
    });

    document.getElementById('backToTop')?.addEventListener('click', () => {
        window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
        document.querySelector('.nav-logo')?.focus({ preventScroll: true });
    });

    // ---------- SCROLL-DRIVEN UI (rAF throttled) ----------
    const backToTop = document.getElementById('backToTop');
    const scrollProgress = document.getElementById('scrollProgress');
    const timeline = document.querySelector('.timeline');
    const timelineProgress = document.getElementById('timelineProgress');
    let lastScrollY = window.scrollY;
    let scrollQueued = false;

    function onScroll() {
        scrollQueued = false;
        const y = window.scrollY;
        const max = document.documentElement.scrollHeight - window.innerHeight;

        navbar?.classList.toggle('scrolled', y > 50);

        // On small screens, hide the bar while scrolling down and bring it back on scroll up.
        if (navbar && window.innerWidth <= 768 && !menuIsOpen()) {
            navbar.classList.toggle('nav-hidden', y > lastScrollY && y > 200);
        } else {
            navbar?.classList.remove('nav-hidden');
        }

        // Active nav link = last section whose top has passed the navbar.
        const probe = y + (navbar ? navbar.offsetHeight : 0) + window.innerHeight * 0.25;
        let current = sections[0]?.id;
        for (const section of sections) {
            if (section.offsetTop <= probe) current = section.id;
        }
        if (max > 0 && y >= max - 2) current = sections[sections.length - 1]?.id; // bottom of page
        if (current) setActiveLink(current);

        if (scrollProgress) scrollProgress.style.transform = `scaleX(${max > 0 ? Math.min(1, y / max) : 0})`;

        if (timeline && timelineProgress) {
            const rect = timeline.getBoundingClientRect();
            const progress = Math.max(0, Math.min(100, ((window.innerHeight / 2 - rect.top) / rect.height) * 100));
            timelineProgress.style.height = `${progress}%`;
        }

        backToTop?.classList.toggle('visible', y > 500);
        lastScrollY = y;
    }

    window.addEventListener('scroll', () => {
        if (!scrollQueued) {
            scrollQueued = true;
            requestAnimationFrame(onScroll);
        }
    }, { passive: true });
    window.addEventListener('resize', onScroll);
    onScroll();

    // ---------- TYPING ANIMATION ----------
    const typedText = document.getElementById('typedText');
    const roles = [
        'AI Architecture Enthusiast',
        'Systems & Hardware Explorer',
        'Front-End Developer',
        'Computer Vision Learner',
        'B.Tech AI @ NIT Rourkela',
        'Deep Learning',
        'Code Optimizer',
    ];
    if (typedText && !prefersReducedMotion()) {
        let roleIndex = 0;
        let charIndex = roles[0].length;
        let deleting = true;
        const tick = () => {
            const role = roles[roleIndex];
            charIndex += deleting ? -1 : 1;
            typedText.textContent = role.substring(0, charIndex);
            let delay = deleting ? 40 : 80;
            if (!deleting && charIndex === role.length) {
                delay = 2000;
                deleting = true;
            } else if (deleting && charIndex === 0) {
                deleting = false;
                roleIndex = (roleIndex + 1) % roles.length;
                delay = 300;
            }
            setTimeout(tick, delay);
        };
        setTimeout(tick, 2000); // show the first role in full before cycling
    }

    // ---------- ENTRANCE ANIMATIONS, COUNTERS & PROGRESS BARS ----------
    function fillBars(scope) {
        scope.querySelectorAll('.skill-progress').forEach((bar) => { bar.style.width = `${bar.dataset.progress}%`; });
        scope.querySelectorAll('.learning-fill').forEach((fill) => { fill.style.width = `${fill.dataset.width}%`; });
    }

    function animateCounters() {
        document.querySelectorAll('.stat-number').forEach((counter) => {
            const target = parseInt(counter.dataset.count, 10);
            if (Number.isNaN(target) || prefersReducedMotion()) return; // already shows the final value
            const duration = 1600;
            let start = null;
            const step = (ts) => {
                if (start === null) start = ts;
                const p = Math.min((ts - start) / duration, 1);
                const eased = 1 - Math.pow(1 - p, 3);
                counter.textContent = String(Math.round(eased * target));
                if (p < 1) requestAnimationFrame(step);
            };
            counter.textContent = '0';
            requestAnimationFrame(step);
        });
    }

    const animated = document.querySelectorAll('.animate-on-scroll, .skills-grid');
    if ('IntersectionObserver' in window) {
        const observer = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (!entry.isIntersecting) return;
                const el = entry.target;
                el.classList.add('animated');
                if (el.classList.contains('hero-stats')) animateCounters();
                fillBars(el);
                observer.unobserve(el);
            });
        }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
        animated.forEach((el) => observer.observe(el));
    } else {
        animated.forEach((el) => { el.classList.add('animated'); fillBars(el); });
    }

    // ---------- SKILLS TABS (WAI-ARIA tabs pattern) ----------
    const skillTabs = [...document.querySelectorAll('.skill-tab')];

    function selectTab(tab, focus = false) {
        skillTabs.forEach((t) => {
            const selected = t === tab;
            t.classList.toggle('active', selected);
            t.setAttribute('aria-selected', String(selected));
            t.tabIndex = selected ? 0 : -1;
            const panel = document.getElementById(t.getAttribute('aria-controls'));
            if (!panel) return;
            panel.hidden = !selected;
            panel.classList.toggle('active', selected);
            if (selected) {
                panel.querySelectorAll('.skill-progress').forEach((bar) => { bar.style.width = '0'; });
                requestAnimationFrame(() => requestAnimationFrame(() => fillBars(panel)));
            }
        });
        if (focus) tab.focus();
    }

    skillTabs.forEach((tab, i) => {
        tab.addEventListener('click', () => selectTab(tab));
        tab.addEventListener('keydown', (e) => {
            const keys = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: skillTabs.length - 1 };
            if (!(e.key in keys)) return;
            e.preventDefault();
            selectTab(skillTabs[(keys[e.key] + skillTabs.length) % skillTabs.length], true);
        });
    });

    // ---------- PROJECT FILTERS ----------
    const filterButtons = [...document.querySelectorAll('.filter-btn')];
    const projectCards = [...document.querySelectorAll('.project-card')];
    const projectCount = document.getElementById('projectCount');

    filterButtons.forEach((btn) => {
        btn.addEventListener('click', () => {
            const filter = btn.dataset.filter;
            filterButtons.forEach((b) => {
                const on = b === btn;
                b.classList.toggle('active', on);
                b.setAttribute('aria-pressed', String(on));
            });
            let shown = 0;
            projectCards.forEach((card) => {
                const match = filter === 'all' || card.dataset.category.split(' ').includes(filter);
                card.hidden = !match;
                if (match) {
                    shown++;
                    card.classList.add('animated');
                }
            });
            if (projectCount) projectCount.textContent = `Showing ${shown} project${shown === 1 ? '' : 's'}`;
        });
    });

    // ---------- COPY EMAIL ----------
    const copyBtn = document.getElementById('copyEmail');
    copyBtn?.addEventListener('click', async () => {
        const email = copyBtn.dataset.email;
        const label = copyBtn.querySelector('.copy-btn-label');
        let ok = false;
        try {
            await navigator.clipboard.writeText(email);
            ok = true;
        } catch {
            // Fallback for browsers/contexts without the async clipboard API.
            const ta = document.createElement('textarea');
            ta.value = email;
            ta.setAttribute('readonly', '');
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            try { ok = document.execCommand('copy'); } catch { ok = false; }
            ta.remove();
        }
        copyBtn.classList.toggle('copied', ok);
        if (label) label.textContent = ok ? 'Copied!' : 'Copy failed';
        copyBtn.setAttribute('aria-label', ok ? 'Email address copied' : 'Copy failed, select the address instead');
        setTimeout(() => {
            copyBtn.classList.remove('copied');
            if (label) label.textContent = 'Copy';
            copyBtn.setAttribute('aria-label', 'Copy email address');
        }, 2000);
    });

    // ---------- CONTACT FORM ----------
    // With a Formspree ID (data-formspree-id on the form) messages are posted there.
    // Without one, the visitor's email app opens with the message pre-filled.
    const contactForm = document.getElementById('contactForm');
    const formStatus = document.getElementById('formStatus');
    let statusTimer;

    function showStatus(text, type) {
        clearTimeout(statusTimer);
        formStatus.textContent = text;
        formStatus.className = `form-status ${type}`;
        statusTimer = setTimeout(() => {
            formStatus.textContent = '';
            formStatus.className = 'form-status';
        }, 8000);
    }

    contactForm?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fields = ['name', 'email', 'subject', 'message'].map((id) => document.getElementById(id));
        const values = Object.fromEntries(fields.map((f) => [f.id, f.value.trim()]));
        const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email);

        fields.forEach((f) => f.setAttribute('aria-invalid', String(!values[f.id] || (f.id === 'email' && !emailOk))));
        const firstInvalid = fields.find((f) => f.getAttribute('aria-invalid') === 'true');
        if (firstInvalid) {
            showStatus(values.email && !emailOk ? 'Please enter a valid email address.' : 'Please fill in all fields.', 'error');
            firstInvalid.focus();
            return;
        }

        const formspreeId = contactForm.dataset.formspreeId;
        if (!formspreeId) {
            const to = contactForm.getAttribute('action').replace(/^mailto:/, '');
            const body = `${values.message}\n\n— ${values.name} (${values.email})`;
            window.location.href = `mailto:${to}?subject=${encodeURIComponent(values.subject)}&body=${encodeURIComponent(body)}`;
            showStatus('Opening your email app… If nothing happens, email me directly at the address on the left.', 'success');
            return;
        }

        const submitBtn = contactForm.querySelector('.btn-submit');
        const original = submitBtn.innerHTML;
        submitBtn.innerHTML = '<span>Sending...</span><i class="fas fa-spinner fa-spin" aria-hidden="true"></i>';
        submitBtn.disabled = true;
        try {
            const response = await fetch(`https://formspree.io/f/${encodeURIComponent(formspreeId)}`, {
                method: 'POST',
                body: new FormData(contactForm),
                headers: { Accept: 'application/json' },
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            showStatus("Message sent successfully! I'll get back to you soon.", 'success');
            contactForm.reset();
        } catch {
            showStatus('Oops! There was a problem sending your message. Please email me directly instead.', 'error');
        } finally {
            submitBtn.innerHTML = original;
            submitBtn.disabled = false;
        }
    });

    // ---------- FOOTER YEAR ----------
    const year = document.getElementById('year');
    if (year) year.textContent = String(new Date().getFullYear());
})();
