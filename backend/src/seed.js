require('dotenv').config();
const mongoose = require('mongoose');
const User = require('./models/User');

async function seed() {
  await mongoose.connect(process.env.MONGODB_URI);
  console.log('Connected to MongoDB');

  const email = process.env.ADMIN_EMAIL || 'admin@gps.com';
  const password = process.env.ADMIN_PASSWORD || 'admin123';

  let admin = await User.findOne({ email });
  if (admin) {
    admin.role = 'admin';
    admin.password = password;
    await admin.save();
    console.log(`Admin updated: ${email} / ${password}`);
  } else {
    admin = await User.create({
      name: 'Admin',
      email,
      password,
      role: 'admin',
    });
    console.log(`Admin created: ${email} / ${password}`);
  }

  const demoEmail = 'user@gps.com';
  const demoPassword = 'user123';
  let demo = await User.findOne({ email: demoEmail });
  if (demo) {
    demo.role = 'user';
    demo.password = demoPassword;
    await demo.save();
    console.log(`Demo user updated: ${demoEmail} / ${demoPassword}`);
  } else {
    await User.create({
      name: 'Demo User',
      email: demoEmail,
      password: demoPassword,
      role: 'user',
    });
    console.log(`Demo user created: ${demoEmail} / ${demoPassword}`);
  }

  await mongoose.disconnect();
  process.exit(0);
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
