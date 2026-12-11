(function () {
    'use strict';

    const CONFIG = {
        PLAYER_URL: /^https:\/\/video\.dmm\.co\.jp\/player\/\?/
    };

    const initializePlayerOpenTab = () => {
        const open = unsafeWindow.open.bind(unsafeWindow);
        unsafeWindow.open = (...args) => {
            if (CONFIG.PLAYER_URL.test(args[0])) {
                args.splice(1, 2, '_blank');
            }

            return open(...args);
        };

        console.log('🚀 DMM Player Open Tab が初期化されました');
        console.log('💡 DMM動画を新しいタブで開くように変更します');
    };

    initializePlayerOpenTab();
})();
