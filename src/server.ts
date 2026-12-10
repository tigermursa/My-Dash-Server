import app from './app';
import mongoose from 'mongoose';
import config from './app/config';
import { bootstrapAuth } from './app/modules/auth/auth.bootstrap';

async function server() {
  try {
    await mongoose.connect(config.dataBase as string);
    console.log('🎊 Mongoose connected successfully  🎉');
    await bootstrapAuth();
    app.listen(config.port, () => {
      console.log(`Dear app listening on port ${config.port} 📌`);
    });
  } catch (error) {
    console.log(error);
  }
}

server().catch((err) => console.log(err));
