-- The activity categories users can pick interests from and hosts can use
-- when creating an activity. Safe to run again: names are unique.
INSERT INTO activity_categories (name, description) VALUES
  ('Coffee & Conversations', 'Meet over a cup of coffee and a relaxed chat'),
  ('Food & Dining', 'Try a restaurant, cafe or street food together'),
  ('Movies & Entertainment', 'Watch a movie or catch a show'),
  ('Sports & Fitness', 'Play a sport, go for a run or work out together'),
  ('Outdoor & Adventure', 'Trekking, cycling, camping and day adventures'),
  ('Music & Concerts', 'Live music, gigs and concerts'),
  ('Arts & Culture', 'Museums, galleries, theatre and cultural walks'),
  ('Gaming', 'Board games, video games and arcades'),
  ('Travel & Day Trips', 'Short trips and weekend getaways'),
  ('Learning & Workshops', 'Classes, workshops and skill-sharing sessions')
ON CONFLICT (name) DO NOTHING;
