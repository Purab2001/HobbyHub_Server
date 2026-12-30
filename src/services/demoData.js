// Invented people, groups and events for demonstrations. Places are real areas of
// Dhaka; coordinates are [longitude, latitude].
const PEOPLE = [
    'Arif Rahman', 'Sadia Karim', 'Tanvir Hasan', 'Nusrat Jahan', 'Rafiq Ahmed', 'Mim Akter',
    'Imran Chowdhury', 'Farhana Islam', 'Sakib Mahmud', 'Tasnim Haque', 'Nayeem Sarker', 'Ritu Das',
    'Fahim Kabir', 'Anika Tabassum', 'Shuvo Roy', 'Labiba Noor', 'Mehedi Alam', 'Priya Saha',
    'Zubair Hossain', 'Ishrat Zaman', 'Rakib Uddin', 'Maliha Ferdous', 'Adnan Siddique', 'Sumaiya Rima',
];

// Each event: [title, days from now, start, end, venue, coordinates, places, going, details]
const GROUPS = [
    {
        name: 'Dhanmondi Lake Runners', category: 'Running', location: 'Dhanmondi', max: 60, members: 22,
        about: 'Easy to steady morning runs around the lake. Nobody gets left behind, and most of us stay for tea.',
        events: [
            ['Sunrise 5K', 2, '06:15', '07:30', 'Rabindra Sarobar, Dhanmondi Lake', [90.3756, 23.7465], 30, 17, 'A relaxed 5K at talking pace. Bring water; we stretch together at the end.'],
            ['Interval session', 9, '06:00', '07:00', 'Dhanmondi Lake, Road 8 bridge', [90.3765, 23.7480], 20, 8, 'Six rounds of fast and easy running. Suits anyone who can already run 3K.'],
        ],
        chat: ['Is the next run still on if it rains?', 'Light rain is fine, we only cancel for lightning.'],
    },
    {
        name: 'Old Dhaka Photo Walks', category: 'Photography', location: 'Old Dhaka', max: 40, members: 19,
        about: 'Slow walks through old streets with any camera, including your phone. We share a few favourites afterwards.',
        events: [
            ['Riverfront at first light', 4, '06:00', '09:00', 'Ahsan Manzil main gate', [90.4060, 23.7086], 15, 13, 'Boats, porters and morning light along the Buriganga. Ask before photographing people.'],
            ['Shankhari Bazaar walk', 18, '15:30', '18:00', 'Shankhari Bazaar entrance', [90.4106, 23.7098], 15, 6, 'Colour, craft and narrow lanes. Travel light.'],
        ],
        chat: ['Would a 35mm lens be enough?', 'Yes, it is a good length for these lanes.'],
    },
    {
        name: 'Dice and Cha', category: 'Board Games', location: 'Mohammadpur', max: 30, members: 18,
        about: 'Relaxed evenings with tea and a shelf of games, from quick card games to long strategy.',
        events: [
            ['Open game night', 3, '17:00', '21:00', 'Town Hall Market area, Mohammadpur', [90.3654, 23.7590], 8, 8, 'Come alone or with a friend. We teach the rules at the table.'],
            ['Long strategy session', 11, '15:00', '20:00', 'Shia Masjid Mor, Mohammadpur', [90.3589, 23.7606], 10, 4, 'Longer games for people who enjoy planning ahead.'],
        ],
    },
    {
        name: 'Gulshan Page Turners', category: 'Reading', location: 'Gulshan', max: 25, members: 14,
        about: 'One short book a month, in Bangla or English, then an unhurried evening of talk.',
        events: [
            ['Short stories evening', 6, '18:30', '20:00', 'Gulshan Lake Park', [90.4142, 23.7925], 12, 11, 'Bring one story you liked and tell us why. No need to have read the others.'],
        ],
    },
    {
        name: 'Ramna Sketch Circle', category: 'Drawing & Painting', location: 'Ramna', max: 30, members: 13,
        about: 'Outdoor sketching for beginners and regulars. Pencils and a small book are all you need.',
        events: [
            ['Trees and shade study', 5, '07:30', '10:00', 'Ramna Park, Ramna Batamul', [90.4009, 23.7380], 20, 9, 'We draw for an hour, then lay the books out and compare.'],
            ['Watercolour morning', 19, '08:00', '11:00', 'Charukala, Shahbag', [90.3953, 23.7345], 15, 5, 'Bring your own paints and a cup for water.'],
        ],
    },
    {
        name: 'Weekend Trail Walkers', category: 'Hiking', location: 'Uttara', max: 45, members: 23,
        about: 'Day walks out of the city, with shared transport and an early start.',
        events: [
            ['Bhawal forest day walk', 8, '07:00', '16:00', 'Bhawal National Park gate, Gazipur', [90.4044, 24.0950], 25, 21, 'About 9 km on flat forest paths. Wear shoes that can get muddy and carry lunch.'],
        ],
        chat: ['Where do we meet for the bus?', 'At House Building, Uttara, at 6 in the morning.'],
    },
    {
        name: 'Banani Home Cooks', category: 'Cooking', location: 'Banani', max: 20, members: 12,
        about: 'We cook one dish together, swap recipes and eat what we make.',
        events: [
            ['Pitha workshop', 10, '16:00', '19:00', 'Banani Road 11', [90.4043, 23.7940], 10, 9, 'Bhapa and chitoi pitha from scratch. Ingredients are shared.'],
        ],
    },
    {
        name: 'Mirpur Writers Table', category: 'Writing', location: 'Mirpur', max: 20, members: 9,
        about: 'Bring a page, read it aloud if you like, and get kind, useful notes.',
        events: [
            ['Open page night', 7, '18:00', '20:00', 'Mirpur 10 circle', [90.3687, 23.8069], 12, 5, 'Fiction, poetry or essays. Five minutes each.'],
        ],
    },
    {
        name: 'Hatirjheel Anglers', category: 'Fishing', location: 'Badda', max: 15, members: 8,
        about: 'Patient mornings by the water. Beginners can borrow a rod.',
        events: [
            ['Beginners morning', 12, '06:30', '10:00', 'Purbachal lakeside, 300 Feet Road', [90.4940, 23.8350], 8, 3, 'We cover knots, bait and releasing small fish.'],
        ],
    },
    {
        name: 'Bashundhara Game Club', category: 'Video Gaming', location: 'Bashundhara', max: 50, members: 21,
        about: 'Friendly tournaments and co-op nights. All skill levels, no trash talk.',
        events: [
            ['Football tournament', 13, '14:00', '19:00', 'Bashundhara R/A Block C', [90.4330, 23.8150], 16, 14, 'Knockout bracket, controllers provided. Bring your own if you prefer.'],
        ],
    },
];

module.exports = { PEOPLE, GROUPS };
