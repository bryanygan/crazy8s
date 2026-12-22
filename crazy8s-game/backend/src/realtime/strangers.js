// What keeps games between strangers pleasant: decent names, set phrases
// instead of free chat, and a wait for people who keep walking out.
const { RegExpMatcher, englishDataset, englishRecommendedTransformers, parseRawPattern } = require('obscenity');

const words = englishDataset;
['hitler', '|nazi'].forEach(word => words.addPhrase(phrase => phrase.setMetadata({ originalWord: word }).addPattern(parseRawPattern(word))));
const matcher = new RegExpMatcher({ ...words.build(), ...englishRecommendedTransformers });

// Also catches words s.p.e.l.l.e.d out, without joining up ordinary words
const joinSingleLetters = (name) => name.replace(/(?<=(^|[^\p{L}\p{N}])[\p{L}\p{N}])[\s._-]+(?=[\p{L}\p{N}]([^\p{L}\p{N}]|$))/gu, '');
const isDecent = (name) => !matcher.hasMatch(name) && !matcher.hasMatch(joinSingleLetters(name));

// Players send a position in this list. Keep the order the same as PHRASES in
// the frontend's Phrases.jsx.
const PHRASES = ['Hello!', 'Good luck!', 'Nice one!', 'Oh no!', 'Sorry!', 'Thanks!', 'So close!', 'Good game!'];

const BOT_NAMES = ['Biscuit', 'Domino', 'Mochi', 'Olive', 'Pepper', 'Pickle', 'Waffles', 'Ziggy'];

// Remembers who left games early. The guest ID is only the browser's word, so
// this is a nudge and not a ban.
class Leavers {
    constructor(windowMs = 15 * 60 * 1000) {
        this.windowMs = windowMs;
        this.leftAt = new Map(); // guest ID -> times
    }

    recent(guest) {
        return (this.leftAt.get(guest) || []).filter(time => Date.now() - time < this.windowMs);
    }

    add(guest) {
        for (const id of [...this.leftAt.keys()]) if (!this.recent(id).length) this.leftAt.delete(id);
        this.leftAt.set(guest, [...this.recent(guest), Date.now()]);
    }

    // The first time is free, then a minute, then five
    secondsToWait(guest) {
        const times = this.recent(guest);
        if (times.length < 2) return 0;
        const wait = times.length === 2 ? 60 : 300;
        return Math.max(0, Math.ceil(wait - (Date.now() - times.at(-1)) / 1000));
    }
}

module.exports = { isDecent, PHRASES, BOT_NAMES, Leavers };
