// ==UserScript==
// @name         Gemini Inline Actions
// @namespace    unvency
// @version      2.0
// @match        https://gemini.google.com/*
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    // Inline action buttons mapped by Gemini's internal menu item `value` attribute.
    // `conditional: true` hides the button on messages where that option is not available in the menu.
    const BUTTONS = [
        {
            value: 'sources',
            fallbackLabel: 'Show sources',
            icon: 'link_2',
            font: 'lumi',
            conditional: true
        },
        {
            value: 'thoughts',
            fallbackLabel: 'Show thinking',
            icon: 'psychology',
            font: 'google',
            conditional: false
        },
        {
            value: 'tts',
            fallbackLabel: 'Listen',
            icon: 'volume_up',
            font: 'google',
            conditional: false
        },
        {
            value: 'export_to_docs',
            altValues: ['docs', 'export-to-docs'],
            fallbackLabel: 'Export to Docs',
            icon: 'description',
            font: 'google',
            conditional: true
        },
        {
            value: 'draft_in_gmail',
            altValues: ['gmail', 'draft-in-gmail'],
            fallbackLabel: 'Draft in Gmail',
            icon: 'mail',
            font: 'google',
            conditional: true
        },
        {
            value: 'branch',
            fallbackLabel: 'Start new chat from here',
            icon: 'account_tree',
            font: 'google',
            conditional: false
        }
    ];

    // Cache for localized labels extracted directly from Gemini's DOM
    const localizedLabels = {};
    let moreOptionsLabel = 'More options';

    // 1. Inject styles matching Gemini's native 20px icon sizing & Material tooltip tokens
    const style = document.createElement('style');
    style.textContent = `
        .tm-inline-wrapper {
            display: inline-flex;
            align-items: center;
            justify-content: center;
        }

        .tm-inline-wrapper.tm-hidden {
            display: none !important;
        }

        /* Match Gemini's exact 20px action-bar icon size and prevent doubled ligatures */
        .tm-inline-wrapper mat-icon {
            width: 20px !important;
            height: 20px !important;
            font-size: 20px !important;
            line-height: 1 !important;
            letter-spacing: normal !important;
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            overflow: hidden !important;
            white-space: nowrap !important;
            font-variation-settings: 'FILL' 0, 'wght' 400, 'GRAD' 0, 'opsz' 20 !important;
        }

        .tm-inline-wrapper mat-icon::before,
        .tm-inline-wrapper mat-icon::after {
            content: none !important;
            display: none !important;
        }

        /* Native Material tooltip styling calibrated to match Gemini's rendered tooltip */
        .tm-gem-tooltip {
            position: fixed;
            background: var(--mat-tooltip-container-color, #303030);
            color: var(--mat-tooltip-supporting-text-color, #f2f2f2);
            border-radius: var(--mat-tooltip-container-shape, 4px);
            font-family: var(--mat-tooltip-supporting-text-font, "Google Sans Flex", "Google Sans Text", "Google Sans", Roboto, Arial, sans-serif);
            font-size: 13px;
            line-height: 18px;
            letter-spacing: 0.1px;
            font-weight: 400;
            padding: 6px 10px;
            min-height: 28px;
            box-sizing: border-box;
            display: inline-flex;
            align-items: center;
            pointer-events: none;
            z-index: 999999;
            opacity: 0;
            transform: translateX(-50%) scale(0.95);
            transition: opacity 0.1s cubic-bezier(0, 0, 0.2, 1), transform 0.1s cubic-bezier(0, 0, 0.2, 1);
            white-space: nowrap;
            box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);
        }

        .tm-gem-tooltip.visible {
            opacity: 1;
            transform: translateX(-50%) scale(1);
        }

        /* Move CDK menu off-screen during silent programmatic checks/clicks so it never flashes */
        body.tm-hide-overlay .cdk-overlay-container {
            opacity: 0 !important;
            visibility: hidden !important;
            pointer-events: none !important;
        }

        body.tm-hide-overlay .cdk-overlay-pane {
            transform: translate(-9999px, -9999px) !important;
            transition: none !important;
            animation: none !important;
        }
    `;
    document.head.appendChild(style);

    // 2. Reusable tooltip element inside .theme-host so theme variables resolve
    let tooltip = null;
    let tooltipTimeout = null;
    let nativeTooltipSynced = false;

    function ensureTooltip() {
        const themeRoot = document.querySelector('.theme-host') || document.body;
        if (!tooltip || !themeRoot.contains(tooltip)) {
            tooltip = document.createElement('div');
            tooltip.className = 'tm-gem-tooltip';
            themeRoot.appendChild(tooltip);
        }

        if (!nativeTooltipSynced) {
            const nativeSurface = document.querySelector('.mat-mdc-tooltip-surface, .mdc-tooltip__surface');
            if (nativeSurface) {
                const cs = window.getComputedStyle(nativeSurface);
                if (cs.fontSize && parseFloat(cs.fontSize) > 0) {
                    tooltip.style.fontSize = cs.fontSize;
                    tooltip.style.lineHeight = cs.lineHeight;
                    tooltip.style.fontFamily = cs.fontFamily;
                    tooltip.style.fontWeight = cs.fontWeight;
                    tooltip.style.letterSpacing = cs.letterSpacing;
                    tooltip.style.padding = cs.padding;
                    tooltip.style.borderRadius = cs.borderRadius;
                    nativeTooltipSynced = true;
                }
            }
        }
    }

    function resolveConfigKey(cfg) {
        if (localizedLabels[cfg.value]) return cfg.value;
        if (cfg.altValues) {
            for (const alt of cfg.altValues) {
                if (localizedLabels[alt]) return alt;
            }
        }
        return cfg.value;
    }

    function getLabel(cfg) {
        if (cfg.value === '__menu__') {
            return moreOptionsLabel;
        }
        const key = resolveConfigKey(cfg);
        return localizedLabels[key] || cfg.fallbackLabel;
    }

    function showTooltip(targetBtn, cfg) {
        clearTimeout(tooltipTimeout);
        tooltipTimeout = setTimeout(() => {
            ensureTooltip();
            const rect = targetBtn.getBoundingClientRect();
            const label = getLabel(cfg);
            targetBtn.setAttribute('aria-label', label);
            tooltip.textContent = label;
            tooltip.style.left = (rect.left + rect.width / 2) + 'px';
            tooltip.style.top = (rect.bottom + 4) + 'px';
            tooltip.classList.add('visible');
        }, 250);
    }

    function hideTooltip() {
        clearTimeout(tooltipTimeout);
        if (tooltip) {
            tooltip.classList.remove('visible');
        }
    }

    // Properly close any open Angular CDK menu via backdrop click and Escape key
    function closeCdkMenu() {
        const backdrop = document.querySelector('.cdk-overlay-backdrop');
        if (backdrop) {
            backdrop.click();
        }
        document.dispatchEvent(new KeyboardEvent('keydown', {
            key: 'Escape',
            code: 'Escape',
            keyCode: 27,
            bubbles: true
        }));
    }

    // Extract localized labels from all rendered menu items and return available item values
    function harvestMenuItems() {
        const availableValues = new Set();
        document.querySelectorAll('gem-menu-item[value]').forEach(menuItem => {
            const val = menuItem.getAttribute('value');
            if (!val) return;
            availableValues.add(val);

            const textEl = menuItem.querySelector('.mat-mdc-menu-item-text') || menuItem;
            const cloneText = textEl.cloneNode(true);
            cloneText.querySelectorAll('mat-icon').forEach(ic => ic.remove());
            const cleanLabel = cloneText.textContent.trim();
            if (cleanLabel) {
                localizedLabels[val] = cleanLabel;
            }
        });
        return availableValues;
    }

    // Update visibility & localized aria-labels for all buttons in a message's action bar
    function syncContainerButtons(container, availableValues) {
        BUTTONS.forEach(cfg => {
            const wrapper = container.querySelector(`.tm-inline-wrapper[data-tm-value="${cfg.value}"]`);
            if (!wrapper) return;

            const btn = wrapper.querySelector('button');
            if (btn) {
                btn.setAttribute('aria-label', getLabel(cfg));
            }

            if (cfg.conditional && availableValues) {
                const keys = [cfg.value, ...(cfg.altValues || [])];
                const exists = keys.some(k => availableValues.has(k));
                wrapper.classList.toggle('tm-hidden', !exists);
            }
        });
    }

    // 3. Serial queue to silently inspect or trigger native menus without overlapping CDK overlays
    let menuQueue = Promise.resolve();

    function enqueueMenuAction(container, targetCfg = null) {
        menuQueue = menuQueue.then(() => runNativeMenuAction(container, targetCfg)).catch(() => {});
        return menuQueue;
    }

    async function runNativeMenuAction(container, targetCfg) {
        const moreButton = container.querySelector('.menu-button-wrapper button');
        if (!moreButton) return;

        document.body.classList.add('tm-hide-overlay');

        try {
            moreButton.click();
            await new Promise(r => setTimeout(r, 70));

            const availableValues = harvestMenuItems();
            syncContainerButtons(container, availableValues);

            if (targetCfg) {
                const keys = [targetCfg.value, ...(targetCfg.altValues || [])];
                let item = null;
                for (const k of keys) {
                    item = document.querySelector(`gem-menu-item[value="${k}"]`);
                    if (item) break;
                }

                if (item) {
                    item.click();
                } else {
                    closeCdkMenu();
                }
            } else {
                closeCdkMenu();
            }
        } finally {
            await new Promise(r => setTimeout(r, 80));
            if (document.querySelector('.mat-mdc-menu-panel')) {
                closeCdkMenu();
            }
            await new Promise(r => setTimeout(r, 140));
            document.body.classList.remove('tm-hide-overlay');
        }
    }

    // Open the native context menu visibly when clicking our inline 3-dots button
    function openVisibleContextMenu(container) {
        document.body.classList.remove('tm-hide-overlay');
        const moreButton = container.querySelector('.menu-button-wrapper button');
        if (moreButton) {
            moreButton.click();
            setTimeout(() => {
                const availableValues = harvestMenuItems();
                syncContainerButtons(container, availableValues);
            }, 80);
        }
    }

    function copyNgAttributes(source, target) {
        if (!source || !target) return;
        for (const attr of source.attributes) {
            if (attr.name.startsWith('_ngcontent-')) {
                target.setAttribute(attr.name, attr.value);
            }
        }
    }

    // 4. Build an inline action button matching Gemini's native size and classes
    function createButton(template, cfg, container) {
        const wrapper = document.createElement('div');
        wrapper.className = 'tm-inline-wrapper';
        wrapper.dataset.tmValue = cfg.value;
        // Hide conditional buttons (e.g. "Show sources") until confirmed present for this message
        if (cfg.conditional) {
            wrapper.classList.add('tm-hidden');
        }
        copyNgAttributes(template, wrapper);

        const nativeSourceBtn =
            container.querySelector('.menu-button-wrapper button') ||
            template.querySelector('button');

        const button = nativeSourceBtn
            ? nativeSourceBtn.cloneNode(true)
            : document.createElement('button');

        button.removeAttribute('title');
        button.removeAttribute('aria-describedby');
        button.removeAttribute('aria-haspopup');
        button.removeAttribute('aria-expanded');
        button.removeAttribute('aria-controls');
        button.setAttribute('aria-label', getLabel(cfg));
        button.type = 'button';

        button.classList.add('mdc-icon-button', 'mat-mdc-icon-button', 'mat-unthemed', 'mat-mdc-button-base');
        button.querySelectorAll('[title]').forEach(el => el.removeAttribute('title'));

        const oldIcon = button.querySelector('mat-icon');
        if (oldIcon) {
            const freshIcon = document.createElement('mat-icon');
            copyNgAttributes(oldIcon, freshIcon);
            freshIcon.setAttribute('role', 'img');
            freshIcon.setAttribute('aria-hidden', 'true');
            freshIcon.textContent = cfg.icon;

            freshIcon.className = 'mat-icon notranslate mat-ligature-font mat-icon-no-color';
            if (cfg.font === 'google') {
                freshIcon.classList.add('google-symbols');
            } else {
                freshIcon.classList.add('lumi-symbols');
            }

            oldIcon.replaceWith(freshIcon);
        }

        button.addEventListener('mouseenter', () => showTooltip(button, cfg));
        button.addEventListener('mouseleave', hideTooltip);
        button.addEventListener('mousedown', hideTooltip);

        button.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            hideTooltip();

            if (cfg.value === '__menu__') {
                openVisibleContextMenu(container);
            } else {
                enqueueMenuAction(container, cfg);
            }
        });

        wrapper.appendChild(button);
        return wrapper;
    }

    // 5. Inject inline buttons into each message action bar
    function decorate(container) {
        if (container.dataset.tmButtonsInstalled) return;

        const copyButton = container.querySelector('copy-button');
        if (!copyButton) return;

        container.dataset.tmButtonsInstalled = '1';

        const origMoreBtn = container.querySelector('.menu-button-wrapper button');
        if (origMoreBtn) {
            const nativeAria = origMoreBtn.getAttribute('aria-label');
            if (nativeAria) {
                moreOptionsLabel = nativeAria.trim();
            }
        }

        let insertAfter = copyButton;

        BUTTONS.forEach(cfg => {
            const btn = createButton(copyButton, cfg, container);
            insertAfter.after(btn);
            insertAfter = btn;
        });

        // Explicit 3-dots context menu button at the end of the row
        const menuTriggerBtn = createButton(copyButton, {
            value: '__menu__',
            fallbackLabel: moreOptionsLabel,
            icon: 'more_vert',
            font: 'google',
            conditional: false
        }, container);
        insertAfter.after(menuTriggerBtn);

        // Keep original wrapper in DOM for programmatic menu triggers, hidden visually
        const moreMenu = container.querySelector('.menu-button-wrapper');
        if (moreMenu) {
            moreMenu.style.width = '0px';
            moreMenu.style.overflow = 'hidden';
            moreMenu.style.opacity = '0';
            moreMenu.style.pointerEvents = 'none';
        }

        // Silently inspect this message's menu to harvest localized labels and toggle conditional buttons
        setTimeout(() => enqueueMenuAction(container, null), 400);
    }

    function scan() {
        document.querySelectorAll('message-actions').forEach(decorate);
    }

    scan();

    new MutationObserver(scan).observe(document.body, {
        childList: true,
        subtree: true
    });
})();
