# Shounki Cluster 1.2.2

- **Installs again:** 1.2.0 and 1.2.1 failed with UPDATE_FAILED (generateSomeipInterfaces) in the car. They asked for BMW's speaker sound setting, which the head unit's installer refused with the whole app. It is no longer asked for: the list of signals is the one of 1.1.2.
- **The build** also leaves out any optional signal that the head unit lists but has no instance of.
- **Theme > Details > Speaker sound:** what the head unit's own list says about the artificial engine sound. Names only; nothing is asked of the car.
- **Short dropouts:** a gap of up to 1.5 seconds in the car's speed no longer brings BMW's cluster back (before 1 second). The speed shown stands still meanwhile.

New since 1.1.2 for a car where 1.2.0 and 1.2.1 did not install: see their release notes.

Tested on a computer with a stand-in for the car. Not tested in a car yet.
