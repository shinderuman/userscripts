(function () {
    'use strict';

    const CONFIG = {
        TARGET_SELECTOR: 'div.h-dvh.overflow-hidden h2'
    };

    const changePlayerTitle = () => {
        const titleElement = document.querySelector(CONFIG.TARGET_SELECTOR);
        if (titleElement && titleElement.textContent.trim()) {
            document.title = titleElement.textContent;
            return true;
        }
        return false;
    };

    const setupTitleChangeObserver = () => {
        if (changePlayerTitle()) {
            return;
        }

        const observer = new MutationObserver(() => {
            if (changePlayerTitle()) {
                observer.disconnect();
            }
        });

        observer.observe(document, {
            subtree: true,
            childList: true,
            characterData: true,
            attributeFilter: ['class']
        });
    };

    const init = () => {
        console.log('🚀 DMM Video Player Title Changer を初期化');
        setupTitleChangeObserver();
    };

    init();
})();
