import app from './app';
import mongoose from 'mongoose';
import config from './app/config';
import { bootstrapAuth } from './app/modules/auth/auth.bootstrap';

async function server() {
  try {
    await mongoose.connect(config.dataBase as string);
    console.log('🎊 Mongoose connected successfully  🎉');
    await bootstrapAuth();
  } catch (error) {
    console.log(error);
  }
  // Local/Long-running runs listen directly; on Vercel the exported handler
  // below is used instead ("No exports found" otherwise).
  if (process.env.VERCEL !== '1') {
    app.listen(config.port, () => {
      console.log(`Dear app listening on port ${config.port} 📌`);
    });
  }
}

server().catch((err) => console.log(err));

export default app;
