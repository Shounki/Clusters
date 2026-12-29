# Shounki Cluster 1.2.9

- **The map and valve buttons:** a tap could end in "transport refused ... TEMPORARILY_NOT_ACCEPTED". The app first looked for a second engine computer that this engine does not have, and that search kept the car's diagnostic queue busy. It is skipped now for engines that never have two, the boost readings pause for a tap, and a busy queue is asked again for up to 10 seconds.
- The message is in plain words when the car stays busy.
- **Theme > Details > Boost, torque** starts with the engine computer's number after the first tap.

No new signals. Tested on a computer with a stand-in that is busy the way the car was. Not tested in a car yet.
