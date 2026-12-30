const { z } = require('zod');
const { db, transaction } = require('../db');
const CATEGORIES = require('../categories');
const { HttpError } = require('../errors');
const { listMemberGroups } = require('./groups');
const { ensureUser, ensureOwnerMembership } = require('./userRecords');

const profileInput = z.object({
    bio: z.string().trim().max(500, 'Bio must be 500 characters or fewer').default(''),
    city: z.string().trim().max(80, 'City must be 80 characters or fewer').default(''),
    interests: z
        .array(z.enum(CATEGORIES))
        .max(6, 'Choose up to 6 interests')
        .default([])
        .transform((list) => [...new Set(list)]),
});

// Groups claimed or created before memberships existed still need their owner listed.
const repairOwnerMemberships = async (uid) => {
    const owned = await db.collection('groups').find({ ownerUid: uid }, { projection: { _id: 1 } }).toArray();
    const listed = await db.collection('memberships').find({ uid, role: 'owner' }).toArray();
    const known = new Set(listed.map((membership) => String(membership.groupId)));
    for (const { _id } of owned) {
        if (known.has(String(_id))) continue;
        await transaction((session) => ensureOwnerMembership(_id, uid, session));
    }
};

const toProfile = (person) => ({
    uid: person.uid,
    name: person.name || 'Member',
    photo: person.photo || '',
    bio: person.bio || '',
    city: person.city || '',
    interests: person.interests || [],
    memberSince: person.createdAt,
});

const findPerson = async (uid) => db.collection('users').findOne({ uid });

const getPublicProfile = async (uid) => {
    const person = await findPerson(uid);
    if (!person) throw new HttpError(404, 'Profile not found');
    return { ...toProfile(person), groups: await listMemberGroups(uid) };
};

const getOwnProfile = async (user) => {
    await ensureUser(user);
    return toProfile(await findPerson(user.uid));
};

const updateProfile = async (user, body) => {
    const input = profileInput.parse(body);
    await ensureUser(user);
    await db.collection('users').updateOne({ uid: user.uid }, { $set: { ...input, updatedAt: new Date() } });
    return toProfile(await findPerson(user.uid));
};

// Called after sign-in and profile changes. Everything comes from the verified token.
const syncUser = async (user) => {
    const now = new Date();
    await db.collection('users').updateOne(
        { uid: user.uid },
        {
            $set: { email: user.email, name: user.name, photo: user.photo, updatedAt: now },
            $setOnInsert: { createdAt: now },
        },
        { upsert: true },
    );

    // Groups made before accounts were tracked only store the creator's email.
    // Anyone can register an address they do not own, so it must be verified first.
    let claimedGroups = 0;
    if (user.email && user.emailVerified) {
        const result = await db
            .collection('groups')
            .updateMany(
                { creatorEmail: user.email, ownerUid: { $exists: false } },
                { $set: { ownerUid: user.uid } },
                { collation: { locale: 'en', strength: 2 } },
            );
        claimedGroups = result.modifiedCount;
    }

    await repairOwnerMemberships(user.uid);

    if (user.name) {
        await db
            .collection('groups')
            .updateMany(
                { ownerUid: user.uid },
                { $set: { createdBy: user.name, creatorImg: user.photo } },
            );
    }

    return {
        uid: user.uid,
        name: user.name,
        photo: user.photo,
        emailVerified: user.emailVerified,
        claimedGroups,
    };
};

module.exports = { syncUser, getPublicProfile, getOwnProfile, updateProfile };
