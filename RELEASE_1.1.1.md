# Shounki Cluster 1.1.1

- **No more drop back to BMW's cluster when memory runs out:** all cluster apps share 16 MB, and the theme took too much of it. With CarPlay's map it is now about 10 MB (13 with the 3D car up), before up to 15. If the memory is full all the same, the theme and the head-up display ask again by themselves.
- **Centre screen map:** about 14 pictures a second on the test bench, before about 1.
- **Startup animation** plays after the car wakes from sleep too.
- **Sport and Track, G page:** the stripe follows Theme > Stripe On / Off, and stands left of a spot BMW draws over.
- **Road, Power page:** intake air temperature.
- **Theme > Details:** shows the intake air reading, and long lines are no longer cut off.

Tested on a computer with cluster-render 0.11.5 and a stand-in for the car. Not tested in a car yet.
