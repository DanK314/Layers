import { resetGameStorage, resetDescription } from './secret-progress.js';
import { audioSettings } from './audio-settings.js';

export function setupTitleSettings(progress) {
    const $ = id => document.getElementById(id);
    const dialog = $('settings-dialog');
    const confirmation = $('reset-confirmation');
    const volume = $('settings-volume');
    const volumeValue = $('settings-volume-value');
    function renderVolume() {
        volume.value = String(Math.round(audioSettings.volume * 100));
        volumeValue.textContent = `${volume.value}%`;
        volume.setAttribute('aria-valuetext', `${volume.value}%`);
    }
    renderVolume();
    volume.addEventListener('input', () => {
        const saved = audioSettings.setVolume(Number(volume.value) / 100);
        renderVolume();
        $('settings-status').textContent = saved ? '' : 'Volume applies for this session. Could not save the setting.';
    });
    $('close-settings').addEventListener('click', () => void window.pageTransitions.closeDialog(dialog));
    $('reset-data').addEventListener('click', () => {
        $('reset-description').textContent = resetDescription(progress.count);
        confirmation.hidden = false;
        $('cancel-reset').focus();
    });
    $('cancel-reset').addEventListener('click', () => {
        confirmation.hidden = true;
        $('reset-data').focus();
    });
    $('confirm-reset').addEventListener('click', () => {
        try {
            resetGameStorage();
            // Reload discards in-memory progress, bindings and the temporary logo.
            const url = new URL(window.location.href);
            url.searchParams.delete('startGame');
            url.searchParams.delete('map');
            window.location.replace(url.href);
        } catch {
            $('settings-status').textContent = 'Could not reset saved data. Check browser storage permissions and try again.';
        }
    });
    dialog.addEventListener('close', () => {
        confirmation.hidden = true;
        $('reset-description').textContent = '';
        $('settings-status').textContent = '';
    });
    return () => {
        confirmation.hidden = true;
        renderVolume();
        void window.pageTransitions.openDialog(dialog, () => volume.focus());
    };
}
