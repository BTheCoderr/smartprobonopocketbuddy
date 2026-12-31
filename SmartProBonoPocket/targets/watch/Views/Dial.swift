import SwiftUI

/// The shared shape of the app: a ring of ticks that always shows real data.
struct Dial: View {
  var count = 60
  var color = Theme.teal
  var tick: CGFloat = 8
  var width: CGFloat = 2.5
  /// Lit part of the ring, clockwise from the top.
  var progress = 1.0
  /// Emphasized positions, 0..<1.
  var marks: [Double] = []
  /// Extra tick length, 0...1. When set, ticks grow outward.
  var levels: [Double]?

  var body: some View {
    Canvas { context, size in
      let center = CGPoint(x: size.width / 2, y: size.height / 2)
      let outer = min(size.width, size.height) / 2 - width
      func line(_ turn: Double, from inner: CGFloat, to end: CGFloat, _ color: Color, _ width: CGFloat) {
        let angle = turn * 2 * .pi - .pi / 2
        var path = Path()
        path.move(to: CGPoint(x: center.x + cos(angle) * inner, y: center.y + sin(angle) * inner))
        path.addLine(to: CGPoint(x: center.x + cos(angle) * end, y: center.y + sin(angle) * end))
        context.stroke(path, with: .color(color), style: StrokeStyle(lineWidth: width, lineCap: .round))
      }
      for index in 0..<count {
        let turn = Double(index) / Double(count)
        if let levels {
          let level = levels[index % levels.count]
          let base = outer - 18
          line(turn, from: base, to: base + 4 + 14 * level, color.opacity(0.4 + 0.6 * level), width)
        } else {
          let lit = turn < progress - 0.0001
          line(turn, from: outer - tick, to: outer, lit ? color : .white.opacity(0.16), width)
        }
      }
      for mark in marks { line(mark, from: outer - tick - 5, to: outer, Theme.teal, 4) }
    }
    .accessibilityHidden(true)
  }
}

/// Centers a dial on the whole display, clear of the corner buttons.
struct DialScreen<Ring: View, Center: View>: View {
  var scale: CGFloat = 0.8
  /// Vertical center, as a share of the display height.
  var middle: CGFloat = 0.53
  @ViewBuilder var ring: Ring
  @ViewBuilder var center: Center

  var body: some View {
    GeometryReader { space in
      let diameter = min(space.size.width * scale, space.size.height * 0.68)
      ZStack {
        ring
        center.frame(width: diameter * 0.7, height: diameter * 0.7)
      }
      .frame(width: diameter, height: diameter)
      .position(x: space.size.width / 2, y: space.size.height * middle)
    }
    .ignoresSafeArea()
  }
}

/// The main control on Home, Record and Check-In.
struct DialButton: View {
  let title: String
  var detail: String?
  var tint = Theme.teal
  let action: () -> Void

  var body: some View {
    Button(action: action) {
      ZStack {
        Circle().fill(RadialGradient(colors: [tint.opacity(0.42), tint.opacity(0.17)],
                                     center: .top, startRadius: 0, endRadius: 110))
        Circle().strokeBorder(tint.opacity(0.4), lineWidth: 1)
        VStack(spacing: 1) {
          Text(title)
            .font(.system(.title2, weight: .semibold))
            .lineLimit(1)
            .minimumScaleFactor(0.5)
          if let detail {
            Text(detail)
              .font(.footnote)
              .foregroundStyle(.white.opacity(0.7))
              .lineLimit(1)
              .minimumScaleFactor(0.6)
          }
        }
        .padding(.horizontal, 12)
      }
      .contentShape(Circle())
    }
    .buttonStyle(PressScale())
  }
}

struct PressScale: ButtonStyle {
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .scaleEffect(configuration.isPressed && !reduceMotion ? 0.94 : 1)
      .opacity(configuration.isPressed ? 0.75 : 1)
      .animation(reduceMotion ? nil : .spring(duration: 0.25), value: configuration.isPressed)
  }
}
