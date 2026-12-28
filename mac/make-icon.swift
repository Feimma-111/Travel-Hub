import AppKit

/// Draws the app icon at one size, with the margin and round corners Mac icons have.
/// Usage: make-icon <source.png> <size> <output.png>
let args = CommandLine.arguments
let size = CGFloat(Int(args[2])!)
let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(size), pixelsHigh: Int(size), bitsPerSample: 8, samplesPerPixel: 4,
                              hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
NSGraphicsContext.current!.imageInterpolation = .high
let margin = size * 100 / 1024
let box = NSRect(x: 0, y: 0, width: size, height: size).insetBy(dx: margin, dy: margin)
NSBezierPath(roundedRect: box, xRadius: size * 185 / 1024, yRadius: size * 185 / 1024).addClip()
NSImage(contentsOfFile: args[1])!.draw(in: box)
try! bitmap.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: args[3]))
