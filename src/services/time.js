// Events are typed in as a clock time plus a timezone and stored as UTC.
const formatters = new Map();

const formatter = (timeZone) => {
    if (!formatters.has(timeZone)) {
        formatters.set(
            timeZone,
            new Intl.DateTimeFormat('en-CA', {
                timeZone,
                hourCycle: 'h23',
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
            }),
        );
    }
    return formatters.get(timeZone);
};

const isTimeZone = (value) => {
    try {
        formatter(value);
        return true;
    } catch {
        return false;
    }
};

// "2027-01-20T18:00" as shown on a clock in the given timezone.
const toLocal = (date, timeZone) => {
    const part = Object.fromEntries(formatter(timeZone).formatToParts(date).map((p) => [p.type, p.value]));
    return `${part.year}-${part.month}-${part.day}T${part.hour}:${part.minute}`;
};

const toUtc = (local, timeZone) => {
    const wanted = Date.parse(`${local}:00Z`);
    const offsetAt = (time) => Date.parse(`${toLocal(new Date(time), timeZone)}:00Z`) - time;
    // A second pass settles times next to a daylight saving change.
    const first = wanted - offsetAt(wanted);
    return new Date(wanted - offsetAt(first));
};

module.exports = { isTimeZone, toLocal, toUtc };
