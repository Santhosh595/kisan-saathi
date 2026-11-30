/* Single owner of all sound in Kisan Saathi. No other file may call
   speechSynthesis.speak() or create an Audio element. */
(function () {
  class AudioManager {
    constructor() {
      this.element = document.createElement("audio");
      this.element.preload = "auto";
      this.element.style.display = "none";
      document.body.appendChild(this.element);
      this.channel = "BroadcastChannel" in window ? new BroadcastChannel("kisan-audio") : null;
      if (this.channel) {
        this.channel.onmessage = (event) => {
          if (!event || event.data !== "stop") return;
          this.stop();
          if (this.onRemoteStop) this.onRemoteStop();
        };
      }
      this.requestId = 0;
      this.controller = null;
      this.playing = false;
      this.onstart = null;
      this.onend = null;
      this.onRemoteStop = null;
      this.element.addEventListener("ended", () => this._finish());
    }

    stop() {
      this.requestId += 1;
      if (this.controller) { this.controller.abort(); this.controller = null; }
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
      try { this.element.pause(); this.element.currentTime = 0; } catch (e) {}
      if (this.playing) this._finish();
    }

    async play({ audio_url, spoken_text, lang }) {
      this.stop();
      const id = this.requestId;
      const text = String(spoken_text || "");
      if (!text) return;
      if (this.channel) this.channel.postMessage("stop"); // other tabs stop; this tab is not notified
      this.playing = true;
      if (this.onstart) this.onstart();

      if (audio_url) {
        try {
          this.controller = new AbortController();
          const response = await fetch(audio_url, { signal: this.controller.signal });
          if (id !== this.requestId) return;
          if (response.ok) {
            const blob = await response.blob();
            if (id !== this.requestId) return;
            const url = URL.createObjectURL(blob);
            this.element.src = url;
            this.element.currentTime = 0;
            await this.element.play();
            setTimeout(() => URL.revokeObjectURL(url), 30000);
            return;
          }
        } catch (e) {
          if (id !== this.requestId) return;
        }
      }
      if (id !== this.requestId) return;
      await this._browserSpeak(text, lang || "en", id);
    }

    _finish() {
      if (!this.playing) return;
      this.playing = false;
      if (this.onend) this.onend();
    }

    async _browserSpeak(text, lang, id) {
      if (!("speechSynthesis" in window)) { this._finish(); return; }
      const target = (window.KS_CONFIG && window.KS_CONFIG.SPEECH_LANGS[lang]) || "en-IN";
      const sentences = text.split(/(?<=[.!?])\s+/).filter(Boolean);
      let index = 0;
      await new Promise((resolve) => {
        const next = () => {
          if (id !== this.requestId) { resolve(); return; }
          if (index >= sentences.length) { this._finish(); resolve(); return; }
          const utterance = new SpeechSynthesisUtterance(sentences[index++]);
          utterance.lang = target;
          utterance.rate = 0.9;
          const voices = window.speechSynthesis.getVoices() || [];
          const exact = voices.find(v => (v.lang || "").replace("_", "-").toLowerCase() === target.toLowerCase());
          const preferred = exact
            || voices.find(v => (v.lang || "").toLowerCase().startsWith(lang) && /google|natural|neural/i.test(v.name || ""))
            || voices.find(v => (v.lang || "").toLowerCase().startsWith(lang));
          if (preferred) utterance.voice = preferred;
          utterance.onend = next;
          utterance.onerror = next;
          window.speechSynthesis.speak(utterance);
        };
        if (!(window.speechSynthesis.getVoices() || []).length && "onvoiceschanged" in window.speechSynthesis) {
          window.speechSynthesis.onvoiceschanged = next;
          setTimeout(next, 700);
        } else next();
      });
    }
  }

  window.audioManager = new AudioManager();
})();
