package fr.flo.mijote;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class TimerReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
        String a = String.valueOf(i.getAction());
        int id = i.getIntExtra("id", -1);
        if (a.equals(Timers.RING)) Timers.action(c, "ring", id);
        else if (a.equals(Timers.PLUS)) Timers.action(c, "plus", id);
        else if (a.equals(Timers.STOP)) Timers.action(c, "stop", id);
    }
}
